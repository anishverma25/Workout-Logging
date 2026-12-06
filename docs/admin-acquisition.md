# Where new members come from (owner guide)

Migration `20261206000046_acquisition.sql`, app side `src/app/acquisition.ts` and
`src/app/acquisitionSync.ts`. Run the migration in the Supabase SQL editor before merging the
code that uses it (the app works without it; it just keeps waiting to send).

## What is collected

- **Visits:** daily totals only, per category, source, medium, campaign, referring domain and
  first page. No person, IP address, device or browser is stored. A visit is a browser session
  of someone not signed in. Crawlers, Lighthouse and test browsers are not counted.
- **Sign-ups:** for each account made on or after this release, its first touch: category,
  source, utm_source, utm_medium, utm_campaign, referring domain (no page), first page (path
  only) and the day of the first visit. Sent once, at sign-up, from the phone it was made on.
- Never collected: utm_term, utm_content, full referrer addresses, query strings, hashes,
  names, emails, food, workouts or any health data.
- Kept 400 days, then deleted automatically. Deleting an account deletes its row.
- Nobody can read either table from the app. Only the SQL editor (or the service role) can.

## Categories

| Category       | Means                                                                                                                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `organic`      | A search engine sent them (Google, Bing, DuckDuckGo, Yahoo, Ecosia, Yandex, Baidu, Brave)                                                                                                    |
| `ai`           | An AI assistant sent them (ChatGPT, Perplexity, Gemini, Copilot, Claude, DeepSeek, Grok, Meta AI, You, Phind, Poe, Mistral), by its referrer or its `utm_source`                             |
| `social`       | Instagram, Facebook, X, YouTube, LinkedIn, Reddit, WhatsApp, Telegram, Threads, Snapchat, Pinterest, Linktree, or a campaign tag with a social medium (`bio`, `story`, `reel`, `creator`...) |
| `referral`     | Any other website                                                                                                                                                                            |
| `email`        | A webmail referrer, or `utm_medium=email`                                                                                                                                                    |
| `paid`         | An ad click (`gclid`, `msclkid`, or a paid `utm_medium`)                                                                                                                                     |
| `campaign`     | Our own tagged link that fits none of the above                                                                                                                                              |
| `unattributed` | No referrer and no tag. Could be a typed address, a bookmark, an app that hides where it came from (Instagram's in-app browser often does), or a copied link. **Never read it as "direct".** |

Tag the links you control, so they are not unattributed. For example, the Instagram bio link:
`https://macrotrophy.in/?utm_source=instagram&utm_medium=bio`, and a creator's link:
`https://macrotrophy.in/?utm_source=instagram&utm_medium=creator&utm_campaign=rishi10`.

## Reports

Last 30 days, by category, source and first page, with visits, sign-ups, activated sign-ups (a
finished workout or a logged food) and paid sign-ups (a paid order, or an autopay that took a
payment), and the three rates:

```sql
select * from public.acquisition_report(30);
```

Totals by category only:

```sql
select category, sum(visits) as visits, sum(signups) as signups, sum(activated) as activated,
       sum(paid) as paid
from public.acquisition_report(30)
group by category
order by sum(signups) desc;
```

Sign-ups by first page (which page brings members):

```sql
select landing, sum(visits) as visits, sum(signups) as signups, sum(paid) as paid
from public.acquisition_report(90)
group by landing
order by sum(signups) desc;
```

AI assistants only, by day:

```sql
select day, source, landing, visits
from public.acquisition_visits
where category = 'ai'
order by day desc, visits desc
limit 100;
```

Reading the numbers:

- Visitor to sign-up is an estimate: visits are sessions, and one person can visit several times.
  The sign-up to activated and sign-up to paid rates are exact for accounts made after this
  release.
- Accounts made before this release have no first touch and do not appear.
- Members who joined in the iPhone home-screen app or after clearing their browser show as
  `unattributed`, because their first visit was not kept.
