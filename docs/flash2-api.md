# Flash2 API manual

The Flash2 API makes Flash2 movies and apps for you from a description. You describe what you want in plain words, and the AI designs it, builds it and tests it. You get back links to play it, a snippet to put it on your own website, and the Flash2 project itself, which you can keep editing in the Flash2 studio.

There are two kinds:

- **Movies** are short animated cartoons with scenes, motion and music, about 10 to 35 seconds long. They're 1280 × 720.
- **Apps** are small working programs that people tap and type into: a tip splitter, a chore chart, a quiz, a drawing pad. Before you get one, the AI test-uses it by tapping every button and typing in every box. Apps can remember what each visitor entered, in that visitor's own browser.

Base address: `https://magiccatengine.com/api/v1`

Every request and response is JSON, unless a section below says otherwise.

## Quick start

1. Sign in at **https://magiccatengine.com/developers** with Google and press **Make a key**. Copy the key: it's shown only once.
2. Ask for a movie:

```bash
curl https://magiccatengine.com/api/v1/movies \
  -H "Authorization: Bearer f2_YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{"kind": "movie", "prompt": "A paper boat sails across a stormy sea at night and finds a lighthouse", "length": "short", "public": true}'
```

You get an answer at once, with `"status": "building"` and the movie's `id`.

3. Ask about it every 10 seconds or so until `status` is `ready` (usually 1 to 4 minutes):

```bash
curl https://magiccatengine.com/api/v1/movies/MOVIE_ID -H "Authorization: Bearer f2_YOUR_KEY"
```

4. When it's ready, open `urls.play`, or put `embed_html` on your web page.

## Your API key

- Send it with every request: `Authorization: Bearer f2_…`. The header `X-API-Key: f2_…` works too.
- Keep it secret, as you would a password. Anyone with it can make movies on your account, and they use up your plan. **Call the API from your server, never from a web page or an app on someone's phone**, where people could read the key.
- You can have up to 5 keys, for example one per program. Revoke a key at /developers the moment you think someone else has it. It stops working straight away.
- Only a fingerprint (hash) of each key is stored, so we can't show you a key again. If you lose one, revoke it and make a new one.
- The key acts as the Google account that made it. Movies made with it show up in that account's list on our-stuff.ca (**our-stuff.ca/apps/mine**) too.

## What it costs

Each movie or app uses one **Flash2 app** from your account's our-stuff.ca plan. It's the same allowance as making one on our-stuff.ca.

| You have | You can make |
|---|---|
| The $10 CAD a month plan (our-stuff.ca/plan) | 1 movie or app each paid month, then $5 CAD each |
| No plan | $5 CAD each, bought one at a time at our-stuff.ca/plan/pay/app |

- You can buy them ahead of time. A purchase waits until you use it. Your plan's allowance is used first, then the ones you bought, oldest first.
- Each movie or app comes with **10 AI changes**. To use them, you need the plan, or the movie or app must have been bought on its own.
- **If a build fails, it doesn't count.** What it used is given back.
- When there's nothing left, the API answers `402 payment_required` with links for buying another or getting the plan (see *Errors*).
- `GET /account` says how many you have left.

## Making one

### `POST /movies`

| Field | | |
|---|---|---|
| `prompt` | required | What you want, 15 to 2,000 characters. For a movie: who's in it, what happens, the mood. For an app: what it does, and what people tap and type in. |
| `kind` | `"movie"` (default) or `"app"` | |
| `length` | movies: `"short"` (default, about 10 s), `"medium"` (about 20 s) or `"long"` (about 35 s) | |
| `shape` | apps: `"tall"` (default, phone shape, 720 × 1080) or `"wide"` (1280 × 720) | |
| `name` | optional, up to 60 characters | Leave it out and the AI names it. |
| `public` | `true` or `false` (default) | See *Public or private*. |

Example: an app.

```json
{ "kind": "app", "shape": "tall", "prompt": "A tip splitter: type the bill and the number of people, pick 15, 18 or 20 percent, and it shows what each person pays", "public": true }
```

The answer is `202 Accepted`, with the movie object (see below) and `"status": "building"`. The `Location` header is the movie's address.

### Waiting for it

A build takes about 1 to 4 minutes, and apps take longer than movies because they're tested. Call `GET /movies/{id}` every 5 to 15 seconds. `step` says what it's doing, such as "Animating it…" or "Testing every button…".

- `status` is `"ready"`: it's done, and `urls` and `embed_html` are filled in.
- `status` is `"failed"`: `error` says why. It used nothing up, so just make a new one.

You can have up to 3 being made at the same time.

## The movie object

```json
{
  "id": "6b2f0c1e9a7d4b0012ab34cd",
  "kind": "movie",
  "name": "The Paper Boat",
  "status": "ready",
  "step": "",
  "error": null,
  "prompt": "A paper boat sails across a stormy sea at night and finds a lighthouse",
  "description": "A tiny paper boat braves a storm and is guided home by a lighthouse.",
  "public": true,
  "created_at": "2026-12-15T14:02:11.000Z",
  "updated_at": "2026-12-15T14:04:40.000Z",
  "seconds": 12,
  "changes": { "made": 0, "left": 10, "can_undo": false, "edited_by_hand": false },
  "width": 1280,
  "height": 720,
  "urls": {
    "play": "https://magiccatengine.com/flash/play/6b2f0c1e9a7d4b0012ab34cd",
    "still": "https://magiccatengine.com/flash/play/6b2f0c1e9a7d4b0012ab34cd?still=1",
    "embed_js": "https://magiccatengine.com/flash/embed/6b2f0c1e9a7d4b0012ab34cd.js",
    "project": "https://magiccatengine.com/api/v1/movies/6b2f0c1e9a7d4b0012ab34cd/project",
    "html": "https://magiccatengine.com/api/v1/movies/6b2f0c1e9a7d4b0012ab34cd/html",
    "studio": "https://magiccatengine.com/flash?movie=6b2f0c1e9a7d4b0012ab34cd"
  },
  "embed_html": "<iframe src=\"https://magiccatengine.com/flash/play/6b2f…\" width=\"1280\" height=\"720\" …></iframe>"
}
```

| Field | |
|---|---|
| `kind` | `"movie"` or `"app"` |
| `status` | `"building"`, `"ready"` or `"failed"` |
| `seconds` | movies only: how long it runs |
| `shape`, `how_to_use` | apps only: `"tall"` or `"wide"`, and a sentence or two on how to use it |
| `changes` | AI changes it has had and has left; whether the last one can be undone; `edited_by_hand` is true once someone has changed it in the Flash2 studio, after which the AI won't change it any more |
| `urls.play` | a page that plays it, full size. For apps, this page also remembers what each visitor entered. |
| `urls.still` | one picture of it (nothing moves), handy for lists |
| `urls.embed_js` | public movies only: the script for putting it on a `<canvas>` on your page (see *Putting it on your website*) |
| `urls.project` | the Flash2 project (JSON); needs your key |
| `urls.html` | a page that plays it on its own, to download and host yourself; needs your key |
| `urls.studio` | opens it in the Flash2 studio, when you're signed in as its owner |
| `embed_html` | an `<iframe>` you can paste into a web page |
| `urls_expire_at` | private ones only: when the links stop working (see below) |

`urls`, `embed_html`, `width` and `height` appear only when it's `ready`.

## Public or private

- **Public** (`"public": true`): the links work for anyone, for good. Use this for anything you'll put on a website.
- **Private** (the default): only you can see it. The links you get have a pass in them that lasts **6 hours**. Ask for the movie again to get fresh ones. Private movies don't get an `embed_js` link.

Change it at any time with `PATCH /movies/{id}`.

## Putting it on your website

The simplest way is to paste `embed_html` into your page. It scales to fit its box and keeps its shape.

For a canvas of your own (public movies only):

```html
<canvas id="movie"></canvas>
<script src="https://magiccatengine.com/flash/embed/MOVIE_ID.js"></script>
<script>FlickerMovie.embed('#movie', { fit: 'parent' })</script>
```

To host it entirely yourself, save `GET /movies/{id}/html?download=1` as a file and put it on your site. It's one HTML page with the player and the movie inside, so it doesn't need magiccatengine.com. One difference for apps: when you host an app this way, it starts empty each visit. If an app needs to remember what people entered, use `urls.play` or `embed_html`.

## Changing one

### `POST /movies/{id}/changes`

```json
{ "request": "Make the sea calmer and add a moon" }
```

This answers `202` with `"status": "building"`. Wait for it as you did for the first build. Each change uses one of the movie's 10 AI changes. You can make at most 5 AI changes a day across your account.

The AI can't change something that's been edited by hand in the Flash2 studio, because it would undo that work (`409 edited_by_hand`).

### `POST /movies/{id}/undo`

Puts back the version before the last AI change. Only the last change can be undone, and undoing is free.

### `PATCH /movies/{id}`

```json
{ "name": "Storm and Lighthouse", "public": true }
```

Send either field or both. This answers with the movie object.

### `DELETE /movies/{id}`

Deletes it for good. Deleting doesn't give back what it used up. If it's showing on our-stuff.ca (in a post or a page), take it out of there first (`409 in_use`).

## Listing yours

### `GET /movies`

This lists the movies and apps made from a prompt with your account, newest first, including the ones made on our-stuff.ca.

| Query | |
|---|---|
| `limit` | 1 to 100, default 20 |
| `before` | the `next_before` from the last answer, for the next page |
| `status` | only `building`, `ready` or `failed` |

```json
{ "movies": [ { …movie object… } ], "next_before": "6b2f0c1e9a7d4b0012ab34cd" }
```

`next_before` is `null` on the last page.

### `GET /movies/{id}`

One movie object.

### `GET /movies/{id}/project`

The Flash2 project as JSON: layers, keyframes, shapes and, for apps, the script. It opens in the Flash2 studio with **Open** ("Open a .flk / .json project"). Add `?download=1` to get it as a file.

### `GET /movies/{id}/html`

A complete HTML page that plays it. Add `?download=1` to get it as a file.

## Your account

### `GET /account`

```json
{
  "name": "Sam Rivers",
  "username": "samrivers",
  "plan": { "free": false, "active": true, "renews_or_ends": "2027-01-13T18:00:00.000Z", "ending": false },
  "movies_left": 1,
  "unlimited": false,
  "plan_url": "https://our-stuff.ca/plan",
  "buy_one_url": "https://our-stuff.ca/plan/pay/app"
}
```

`movies_left` counts what's left in this month's plan plus any you've bought.

## Errors

Every error looks like this:

```json
{ "error": { "code": "prompt_too_short", "message": "Describe it in at least 15 characters: what happens in it, or what people tap and type in." } }
```

`message` is written for people, so you can show it to your users. Your program should check `code`.

| HTTP | `code` | What to do |
|---|---|---|
| 400 | `bad_json`, `bad_kind`, `bad_length`, `bad_shape`, `bad_public`, `bad_name`, `bad_before`, `prompt_too_short`, `prompt_too_long`, `request_too_short`, `request_too_long`, `nothing_to_change` | Fix the request. |
| 401 | `no_key`, `bad_key` | Send a working key. |
| 402 | `payment_required` | There's nothing left to use. The answer also has `plan_url` and `buy_one_url`. Open one while signed in with the same Google account, then try again. |
| 403 | `suspended` | The account is suspended. |
| 404 | `not_found`, `no_such_endpoint` | Check the id and address. Movies made with another account show as `not_found`. |
| 409 | `building`, `not_ready`, `not_made`, `edited_by_hand`, `no_changes_left`, `nothing_to_undo`, `in_use`, `too_many_movies` | It can't be done right now, or not to this one. The message says why. |
| 413 | `too_large` | Send a smaller body. |
| 429 | `rate_limited`, `too_many_building`, `limit_reached` | Wait. With `rate_limited`, the `Retry-After` header says how many seconds. |
| 500 | `server_error` | Try again in a little while. |
| 503 | `ai_unavailable`, `player_unavailable` | Try again later. |

## Limits

| | |
|---|---|
| Requests | 120 a minute per account |
| New movies and changes | 15 an hour per account (only the ones really started count) |
| Being made at once | 3 |
| AI changes | 10 per movie or app; 5 a day per account |
| Kept | 300 movies and apps per account |
| Keys | 5 per account |

Answers carry `X-RateLimit-Limit` and `X-RateLimit-Remaining` headers.

## Examples

### JavaScript (Node 18 or newer)

```js
const KEY = process.env.FLASH2_KEY, API = 'https://magiccatengine.com/api/v1';
const call = async (path, opts = {}) => {
  const r = await fetch(API + path, { ...opts, headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' } });
  const body = await r.json();
  if (!r.ok) throw Object.assign(new Error(body.error.message), { code: body.error.code, status: r.status });
  return body;
};

let movie = await call('/movies', { method: 'POST', body: JSON.stringify({ kind: 'movie', prompt: 'A fox learns to skate on a frozen pond', public: true }) });
while (movie.status === 'building') {
  await new Promise(r => setTimeout(r, 10000));
  movie = await call('/movies/' + movie.id);
}
if (movie.status === 'failed') throw new Error(movie.error);
console.log(movie.urls.play);
```

### Python

```python
import os, time, requests
API, H = "https://magiccatengine.com/api/v1", {"Authorization": "Bearer " + os.environ["FLASH2_KEY"]}

r = requests.post(API + "/movies", headers=H, json={"kind": "app", "prompt": "A chore chart for three kids with stars for each job done", "public": True})
r.raise_for_status()
movie = r.json()
while movie["status"] == "building":
    time.sleep(10)
    movie = requests.get(API + "/movies/" + movie["id"], headers=H).json()
print(movie["status"], movie.get("urls", {}).get("play"), movie.get("error"))
```

## Writing good prompts

- **Movies:** name the characters, the place, what happens from start to end, and the mood. For example: "A sleepy moon yawns, two stars tuck it in under a cloud blanket, calm music."
- **Apps:** say what it's for, what people type or tap, and what it shows them. For example: "A reading log: type a book's title and pages read today; it shows a weekly total and a streak."
- **Apps work alone, on one device.** They have no internet connection, no logins and no payments, and visitors can't see each other's entries. If you ask for live prices or a shared list, you'll get the best version that works on one device.

## Good to know

- **The movies are yours.** They're kept on your account until you delete them. You can download the project and the HTML page at any time.
- **What isn't allowed on our-stuff.ca isn't allowed here either.** That includes hate, harassment, sexual content involving minors, and content made to deceive. Keys on accounts that break the rules stop working.
- **Questions or problems?** Ask on the message board at magiccatengine.com/board.
