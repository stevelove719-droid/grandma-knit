# Grandma Knit

Type a GitHub username. Grandma puts on her glasses, reads that person's public year, and knits an ugly holiday sweater about it. An owl for the commits at 3 AM. A headstone for the projects left behind. A fruitcake for the repository they kept going back to.

![A knitted sweater with a tree, an owl, a headstone, a fruitcake, a bug and a crab](docs/sweater.png)

**[Get your own sweater](https://grandma-knit-cal7m.sprites.app)** or [watch the 38-second demo](https://grandma-knit-cal7m.sprites.app/demo.mp4).

Made for Fly.io Hack-mas 2026. She runs on a [Sprite](https://sprites.dev) and reads GitHub through a Sprites connector.

## How she works

1. The GitHub connector fetches public repositories, commits and merged pull requests. She only reads, and she has no token of her own.
2. Plain code turns them into facts with evidence, such as "9 commits made between midnight and 5 AM".
3. With the OpenRouter connector, a model plays Grandma. It looks closer at the facts it likes, picks yarn, knits motifs, says something about each, writes a note to herself, and binds off. It can only work through six tools.
4. Every tool checks the work. A motif needs a fact behind it, and a remark can't contain a number that isn't in the facts. She hears about refusals and tries again.
5. If the model is missing, slow or out of credit, fixed rules finish the sweater, so nobody leaves cold.
6. She keeps a small file about each person on the Sprite's disk. Come back later and she knows which abandoned project you picked up again.

There is no database and no build step. The one optional package is Sentry, for tracing.

## Try it without any account

```
node demo.mjs
```

Open http://localhost:3000 and type any name. The GitHub year in the demo is invented, and the page says so.

## Put it on a Sprite

Connect GitHub (and OpenRouter if you want the model) at https://fly.io/connectors, and let the Sprite use them, for example by the name prefix `grandma`. Then:

```
sprite login
sprite create grandma-knit
sprite console -s grandma-knit
```

Inside the Sprite, replace the address with your repository's:

```
git clone https://github.com/YOU/grandma-knit.git && cd grandma-knit
sprite-env services create http --cmd node --args server.mjs --env PORT=8080 --dir "$PWD" --http-port 8080
curl localhost:8080/api/health
```

The last command should say `"github":true`. Leave the console, make the page public, and get its address:

```
sprite use grandma-knit
sprite config update --url-auth public
sprite info
```

## Settings

| Variable | Meaning | Default |
| --- | --- | --- |
| `PORT` | Port to listen on | `3000` |
| `GRANDMA_DATA_DIR` | Where she keeps her little book | `~/.grandma-knit` |
| `GRANDMA_MODEL` | OpenRouter model | `anthropic/claude-haiku-5.5` |
| `GRANDMA_MODEL_SWEATERS_PER_DAY` | Model sweaters per day, then fixed rules | `100` |
| `GRANDMA_REST_MINUTES` | Wait before a new sweater for the same person | `10` |
| `GITHUB_GATEWAY_URL`, `OPENROUTER_GATEWAY_URL` | Connector address, if she can't find it herself | found automatically |
| `SENTRY_DSN` | Turns on agent tracing (run `npm install` first) | off |

Traces hold timings, token counts, tool names and refusals. They leave out usernames, prompts and answers.

## Limits

- She reads the newest 300 commits. When there are more, she says "of the latest 300 I read".
- GitHub's search includes commits other people made under your email address, and it can lag behind.
- Commits in forks are left out, because the search finds every copy.
- Anyone can ask for a sweater for any public GitHub account. There is no public list of the sweaters she has made.

## Tests

```
npm install
npm test
```

## Licences

Code: MIT. Fonts: Kalam (OFL) and Mountains of Christmas (Apache 2.0), with their licences in `public/fonts`.
