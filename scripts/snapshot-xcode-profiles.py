#!/usr/bin/env python3
"""Regenerate tests/fixtures/xcode-device-profiles.json from the Xcode device-type
profiles installed on this Mac (no iOS runtime needed).

Only numbers are copied (screen size, scale, corner radius, Dynamic Island flag).
No Apple artwork is read or stored. Run on macOS with Xcode installed:

    python3 scripts/snapshot-xcode-profiles.py
"""
import json
import subprocess
import sys
from pathlib import Path
from typing import Any, Optional

ROOT = Path('/Library/Developer/CoreSimulator/Profiles/DeviceTypes')
OUT = Path(__file__).resolve().parent.parent / 'tests' / 'fixtures' / 'xcode-device-profiles.json'
DEVICES = [
    'iPhone 18 Pro', 'iPhone 18 Pro Max', 'iPhone 17 Pro', 'iPhone 17 Pro Max', 'iPhone 17',
    'iPhone Air', 'iPhone 16 Plus', 'iPhone 16', 'iPhone 16e', 'iPhone 14 Plus', 'iPhone 11',
    'iPhone SE (3rd generation)', 'iPhone Duo',
]


def find(node: Any, pred: Any) -> Optional[dict]:
    if isinstance(node, dict):
        if pred(node):
            return node
        children = node.values()
    elif isinstance(node, list):
        children = node
    else:
        return None
    for child in children:
        hit = find(child, pred)
        if hit is not None:
            return hit
    return None


def deep(node: Any, key: str) -> Any:
    hit = find(node, lambda d: key in d)
    return None if hit is None else hit[key]


def main() -> int:
    devices: dict = {}
    for name in DEVICES:
        plist = ROOT / f'{name}.simdevicetype' / 'Contents' / 'Resources' / 'capabilities.plist'
        if not plist.exists():
            print(json.dumps({'level': 'error', 'event': 'profile_missing', 'device': name}), file=sys.stderr)
            return 2
        data = json.loads(subprocess.check_output(['plutil', '-convert', 'json', '-o', '-', str(plist)]))
        screen = find(data, lambda d: 'width' in d and 'height' in d and 'scale' in d)
        radius = deep(data, 'DeviceCornerRadius')
        if screen is None or radius is None:
            print(json.dumps({'level': 'error', 'event': 'profile_unreadable', 'device': name}), file=sys.stderr)
            return 3
        devices[name] = {
            'widthPt': screen['width'] / screen['scale'],
            'heightPt': screen['height'] / screen['scale'],
            'scale': screen['scale'],
            'cornerRadius': round(radius, 2),
            'dynamicIsland': bool(deep(data, 'DeviceSupportsDynamicIsland')),
        }
    payload = {
        '_source': 'Numbers read from Xcode CoreSimulator device-type capabilities.plist. Values only; no Apple assets are copied.',
        '_generatedBy': 'scripts/snapshot-xcode-profiles.py',
        'devices': devices,
    }
    OUT.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps({'level': 'info', 'event': 'snapshot_written', 'path': str(OUT), 'count': len(devices)}))
    return 0


if __name__ == '__main__':
    sys.exit(main())
