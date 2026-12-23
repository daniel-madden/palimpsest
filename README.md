# PALIMPSEST

**Can a shared language survive the agents who invented it?**

PALIMPSEST is a browser-based laboratory for studying how simulated agents learn to communicate. Watch a sender and receiver build a code, then replace the population and test what the next generation can learn from the records left behind.

[Visual walkthrough](docs/walkthrough.md) · [User guide](docs/guide.md) · [Methodology](docs/methodology.md) · [Verification](docs/verification/README.md)

![First Contact showing a sender, a receiver, four targets and the live record of their guesses](docs/images/first-contact.png)

## Run locally

Use Node.js 24 and npm. The simulation runs in your browser with no backend or API keys.

```sh
npm ci
npm run dev
```

Open the address printed by Vite and select **Run the introductory demo**. Pause a round to inspect the sender’s reward estimates, or choose **Finish** to see how accuracy changes when messages are randomized.

## Choose an experiment

| Research question | Start here |
| --- | --- |
| Can two agents develop a shared code? | **First Contact** |
| What does a working code look like? | **Known Working Communication** |
| Does the receiver rely on the message? | **Radio Silence** |
| Can records pass a convention to a new population? | **Ancestral Memory** |
| What survives when records are deleted or scrambled? | **Shattered Archives** |
| How robust is a result across seeds and conditions? | **Custom Laboratory** |

In one First Contact run, accuracy reached **100%** with intact messages and **27.5%** with randomized delivery. Random guessing would average 25%. That comparison tests reliance on the message in one run. Studying inheritance requires successor generations and comparisons across seeds.

[Inspect the results](docs/images/results.png) · [Read the export data dictionary](docs/exports.md)

## Development

| Command | Purpose |
| --- | --- |
| `npm test` | Run engine and application tests |
| `npm run build` | Type-check and create the production bundle in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run test:e2e` | Run the [Chromium workflow](docs/README.md#browser-tests) against the preview |

The [documentation index](docs/README.md) maps the source code, research guides, and test reports.

[Changelog](CHANGELOG.md) · [Apache License 2.0](LICENSE)
