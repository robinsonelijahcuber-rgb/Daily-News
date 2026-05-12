# Daily News Brief — Workflow SOP

## Objective

Send a daily HTML email at 7am MT with balanced news coverage across 5 categories:
US Politics, Business, Economics & Finance, Companies & Industries, and Global News.
The email presents conservative and liberal political perspectives side-by-side to avoid bias.

---

## How It Works

1. **Trigger.dev** fires the scheduled task at 14:00 UTC (7am MST / 8am MDT)
2. **5 concurrent Perplexity searches** (sonar-pro model) pull fresh news from the web
3. An **HTML email** is assembled from the search results
4. **Gmail API** sends it to the recipient via OAuth refresh token

**Task file:** `src/trigger/daily-news/daily-news.ts`

---

## Environment Variables

All 6 variables must be set in **both** places:
- `.env` (local development)
- Trigger.dev dashboard → Project → Environment Variables (production)

| Variable | Where to get it |
|---|---|
| `PERPLEXITY_API_KEY` | perplexity.ai → Settings → API |
| `GMAIL_CLIENT_ID` | Google Cloud Console → OAuth credentials |
| `GMAIL_CLIENT_SECRET` | Google Cloud Console → OAuth credentials |
| `GMAIL_REFRESH_TOKEN` | Extracted from Newsletter-agent/token.json |
| `NEWS_RECIPIENT_EMAIL` | The email address to receive the brief |
| `TRIGGER_SECRET_KEY` | cloud.trigger.dev → Project Settings → API Keys |

---

## Deployment

### First-time setup

1. Sign up at [trigger.dev](https://trigger.dev) (free tier available)
2. Create a new project — copy the **project ref** (looks like `proj_abc123`)
3. Update `trigger.config.ts` line 4: replace `REPLACE_WITH_YOUR_PROJECT_REF` with your ref
4. Add all 6 env vars to the Trigger.dev dashboard (staging + production)
5. Run dev server locally to verify: `npm run dev`
6. Trigger a test run via MCP: `mcp__trigger__trigger_task`
7. Confirm the email arrives, then deploy: `npm run deploy` (or use `mcp__trigger__deploy`)

### Subsequent deploys

Any change to task files → `npm run deploy` or `mcp__trigger__deploy`.

---

## Schedule

**Cron:** `0 14 * * *` (UTC)

| Season | UTC offset | Delivery |
|---|---|---|
| Winter (Nov–Mar, MST) | UTC−7 | 7:00am MST ✓ |
| Summer (Mar–Nov, MDT) | UTC−6 | 8:00am MDT ⚠ |

To deliver at exactly 7am year-round, change the cron to `"0 13 * * *"` during MDT season
(March–November). This can be updated in the Trigger.dev dashboard without redeploying.

---

## Adjusting News Topics

To change the 5 search queries, edit the `searchPerplexity(...)` calls inside
`src/trigger/daily-news/daily-news.ts` around line 155–185. Each query is a plain English
string passed to Perplexity's sonar-pro model.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Email not arriving | Env var missing in Trigger.dev dashboard | Add all 6 vars in dashboard (not just .env) |
| Gmail auth error | Refresh token revoked | Re-run OAuth flow in Newsletter-agent, copy new refresh token |
| Perplexity 401 | API key expired or wrong | Check key at perplexity.ai/settings/api |
| Section shows "no content" | Perplexity rate limit | Reduce concurrent searches or upgrade plan |
| Task not firing | Schedule not registered | Check Trigger.dev dashboard → Schedules tab |

---

## When a Run Fails

1. `mcp__trigger__get_run_details` to read the full error trace
2. Fix the issue in `daily-news.ts`
3. Test locally with `npm run dev` + `mcp__trigger__trigger_task`
4. Redeploy with `mcp__trigger__deploy`
5. Update this workflow with any new constraints discovered
