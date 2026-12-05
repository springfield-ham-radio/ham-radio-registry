# ham-radio-registry

Loads and validates HamBench radio JSON configs. The desktop app installs official radios from GitHub Releases via the official catalog; in Node, the registry can also resolve workspace packages.

Docs: [Registry](https://springfield-ham-radio.github.io/ham-radio-docs/developer/registry/) · [Publish a module](https://springfield-ham-radio.github.io/ham-radio-docs/developer/publishing-modules.html) · [ADR 0009 — per-radio modules](https://github.com/springfield-ham-radio/ham-radio-docs/blob/main/docs/developer/adr/0009-per-radio-modules.md)

## Catalog (schema version 3)

`parseModuleCatalog` and `validateModuleCatalog` accept **schema version 3** only. Each `modules[]` entry describes one installable radio. `package` must be `@springfield/radio-module-<id>`, `config` must be `configs/<id>.json`, and the download URL must name `radio-module-<id>-<version>.zip`. `version` and `minApiVersion` must be `major.minor.patch`. Schema versions 1 and 2 are rejected with that schema error alone. Pass `{ channel: 'beta' }` to read `catalog-beta.json` ([ADR 0015](https://github.com/springfield-ham-radio/ham-radio-docs/blob/main/docs/developer/adr/0015-beta-channel-in-module-catalog.md)): every `version` must then be `major.minor.patch-beta.n` (`n` from 1, no leading zeros) and the download URL names that full version. `minApiVersion` stays `major.minor.patch`. The default channel is `stable`. `compareDriverVersions` orders driver versions (`1.0.0-beta.1` < `1.0.0-beta.2` < `1.0.0-beta.10` < `1.0.0` < `1.0.1-beta.1`) and `isBetaDriverVersion` tells a beta version apart. `compareSemver` stays the numeric API-version compare.

See [`radio-configuration-discovery-proposal.md`](./radio-configuration-discovery-proposal.md) for the full field list and install flow.

Node.js 26.13.0 (`.nvmrc`) does not bundle Corepack.

```bash
npm install --global corepack@0.36.0
corepack enable
yarn install
yarn build
yarn test
```
