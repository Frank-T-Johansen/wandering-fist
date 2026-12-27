#!/usr/bin/env python3
"""Sync trusted deployment archives by bytes, preserving unchanged file mtimes.

The archives intentionally use normalized metadata for stable upload checksums.
Do not restore their zero timestamps to the build tree. Go's module index can
key files by size and modification time, so equal-size edits must get new
timestamps. No files outside the managed source tree are written or removed.
"""
import os
from pathlib import Path, PurePosixPath
import stat
import sys
import tarfile
import tempfile

BUNDLES = ("source", "music", "artwork")


def sync(root, cache):
    updated = 0
    uid, gid = os.geteuid(), os.getegid()

    def directory(path):
        nonlocal updated
        try:
            info = path.lstat()
        except FileNotFoundError:
            path.mkdir(mode=0o755)
            updated += 1
            info = path.lstat()
        if not stat.S_ISDIR(info.st_mode):
            raise ValueError(f"Not a real directory: {path}")
        if (info.st_uid, info.st_gid) != (uid, gid):
            os.chown(path, uid, gid)
            updated += 1
        if stat.S_IMODE(info.st_mode) != 0o755:
            path.chmod(0o755)
            updated += 1

    # The playbook creates this root before synchronization.
    directory(root)
    for name in BUNDLES:
        with tarfile.open(cache / (name + ".tar"), "r:") as archive:
            for member in archive:
                relative = PurePosixPath(member.name)
                if relative.is_absolute() or not relative.parts or ".." in relative.parts:
                    raise ValueError(f"Invalid archive path: {member.name}")
                if not (member.isdir() or member.isfile()):
                    raise ValueError(f"Unsupported archive entry: {member.name}")
                destination = root
                parents = relative.parts if member.isdir() else relative.parts[:-1]
                for part in parents:
                    destination = destination / part
                    directory(destination)
                if member.isdir():
                    continue
                destination = destination / relative.name
                data = archive.extractfile(member).read()
                try:
                    info = destination.lstat()
                except FileNotFoundError:
                    info = None
                if info is not None and not stat.S_ISREG(info.st_mode):
                    raise ValueError(f"Not a regular file: {destination}")
                if info is None or destination.read_bytes() != data:
                    # Write a fresh file in the same directory, then atomically
                    # replace the existing inode rather than preserving its mtime.
                    fd, temporary = tempfile.mkstemp(dir=destination.parent)
                    try:
                        with os.fdopen(fd, "wb") as stream:
                            stream.write(data)
                            os.fchmod(stream.fileno(), 0o644)
                        os.replace(temporary, destination)
                    finally:
                        if os.path.exists(temporary):
                            os.unlink(temporary)
                    updated += 1
                else:
                    if (info.st_uid, info.st_gid) != (uid, gid):
                        os.chown(destination, uid, gid)
                        updated += 1
                    if stat.S_IMODE(info.st_mode) != 0o644:
                        destination.chmod(0o644)
                        updated += 1
                    # Repair trees extracted by previous releases once.
                    if info.st_mtime_ns == 0:
                        os.utime(destination, None)
                        updated += 1
    return updated


if __name__ == "__main__":
    try:
        print(f"updated={sync(Path(sys.argv[1]), Path(sys.argv[2]))}")
    except (OSError, ValueError, tarfile.TarError) as error:
        sys.exit(str(error))
