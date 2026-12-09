import { loadResourceSeed, resourceSeedSql } from './resource-seed';

process.stdout.write(resourceSeedSql(loadResourceSeed()) + '\n');
