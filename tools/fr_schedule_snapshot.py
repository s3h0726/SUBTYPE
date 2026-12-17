"""Import a dated, immutable official schedule without replacing released evidence."""

import argparse
import importlib.util
import json
import zipfile
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--resource', type=int, required=True)
    parser.add_argument('--as-of', type=date.fromisoformat, required=True)
    parser.add_argument('--library', type=Path, default=ROOT / 'tools/fr_inventory.py')
    args = parser.parse_args()
    spec = importlib.util.spec_from_file_location('fr_inventory_snapshot', args.library)
    inventory = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(inventory)
    source = next(row for row in inventory.catalog_sources(inventory.json_read(args.cache / 'fr-pan.json'))
                  if row['resourceId'] == args.resource)
    archive = args.cache / f'fr-{args.resource}.zip'
    digest = inventory.sha_file(archive)
    snapshot_id = f'{args.resource}-{args.as_of:%Y%m%d}-{digest[:12]}'
    target = ROOT / 'data/fr/source/schedules/snapshots' / (snapshot_id + '.json')
    if target.exists():
        result = inventory.json_read(target)
        if result['snapshot']['archiveSha256'] != digest or result['snapshotId'] != snapshot_id:
            raise ValueError('Refusing to replace a different pinned snapshot')
    else:
        with zipfile.ZipFile(archive) as bundle:
            result = inventory.import_feed(inventory.Feed(bundle), source, args.as_of)
        result['snapshotId'] = snapshot_id
        result['source'] = source
        result['snapshot'] = {
            'id': snapshot_id, 'resourceId': args.resource, 'asOf': args.as_of.isoformat(),
            'acquiredAt': datetime.now(timezone.utc).isoformat(), 'archiveSha256': digest,
            'sourceUrl': source['downloadUrl'], 'license': source.get('license'),
            'validFrom': source.get('validFrom'), 'validTo': source.get('validTo'),
            'note': 'Official dated source snapshot; existing released schedule evidence is retained separately',
        }
        inventory.json_write(target, result)
    manifest_path = ROOT / 'data/fr/source/schedule-snapshots.json'
    manifest = inventory.json_read(manifest_path) if manifest_path.exists() else {'schemaVersion': 1, 'snapshots': []}
    entry = {**result['snapshot'], 'file': target.relative_to(ROOT).as_posix(),
             'normalizedSha256': inventory.sha_file(target), 'publisher': result['source']['publisher'],
             'catalogSha256': inventory.sha_file(args.cache / 'fr-pan.json'),
             'publishedAt': result['source']['publishedAt'], 'verificationStatus': 'TIMETABLE_IMPORTED'}
    manifest['snapshots'] = sorted([row for row in manifest['snapshots'] if row['id'] != snapshot_id] + [entry],
                                   key=lambda row: row['id'])
    inventory.json_write(manifest_path, manifest, pretty=True)
    print(json.dumps({'snapshotId': snapshot_id, 'lines': len(result['lines']),
                      'patterns': sum(len(line['patterns']) for line in result['lines']),
                      'stations': len(result['stations']), 'source': source}, ensure_ascii=False))


if __name__ == '__main__':
    main()
