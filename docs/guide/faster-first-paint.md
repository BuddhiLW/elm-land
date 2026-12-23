# Faster first paint

### What we'll learn

- Why a page is blank before your app starts
- How to __prerender__ a page, so visitors see it right away
- How to send only the __CSS that page needs__
- How to __check__ that it worked

## Why the page starts blank

The `elm-land build` command creates a single-page app. Its `index.html` has an empty `<body>`, so visitors see nothing until their browser has downloaded and run your JavaScript. On a phone with a slow connection, that can take seconds.

Elm Land has an optional __advanced build__ for this. It runs a few more steps on your `dist` folder after the normal build:

Step | What it does
:-- | :--
`modulepreload` | Tells the browser about your JavaScript files early, so it downloads them while it reads the HTML.
`prerender` | Opens the pages you choose in Chrome, and saves the HTML your app rendered.
`criticalCss` | Puts the CSS a prerendered page needs inside its HTML, so the page doesn't wait for a stylesheet.

Every step is off until you turn it on. Without these settings, your build stays exactly as it was.

## Turning it on

Prerendering uses [Puppeteer](https://pptr.dev) to run Chrome, and [Beasties](https://github.com/danielroe/beasties) to find the CSS each page needs. Install both in your project:

```sh
npm install --save-dev puppeteer beasties
```

Then add `build.advanced` to your `elm-land.json` file:

```jsonc
{
  "app": {
    // ...
    "build": {
      "advanced": {
        "modulepreload": {},
        "prerender": {
          "routes": ["/", "/about"],
          "criticalCss": true
        }
      }
    }
  }
}
```

The next time you run `elm-land build`, it lists what each step did:

```txt
🌈  Elm Land build was successful.
    ✓ modulepreload: 2 chunks hinted in dist/index.html
    ✓ kept the SPA shell in dist/shell.html
    ✓ prerendered "/" into dist/index.html (14.2 KB, critical CSS inlined)
    ✓ prerendered "/about" into dist/about/index.html (9.8 KB, critical CSS inlined)
```

Your `dist` folder now has one HTML file for each route you listed. It also has `shell.html`, the empty page, for all the other routes.

::: warning Your server needs one change

Every route you did __not__ prerender has to get `shell.html`, instead of `index.html`. Otherwise visitors see your home page for a moment before the right page shows up.

The [deployment guide](/guide/deploying#prerendered-pages) has the settings for Netlify, Vercel, and nginx.

:::

## How the CSS gets smaller

With `criticalCss` turned on, Elm Land leaves two things out of the CSS it puts in the HTML:

1. __Rules the page doesn't use.__ If nothing on the page matches `.pricing-table`, that rule isn't there.
2. __Custom properties nothing reads.__ CSS frameworks and design systems often define every color and size on `:root`. If nothing on the page mentions `--color-purple-700`, it isn't there either.

For example, imagine this is your stylesheet:

```css
:root {
  --brand: #1a365d;
  --color-purple-700: #7e22ce;
}
h1 { color: var(--brand); }
.pricing-table { display: grid; }
```

A page with only an `<h1>` gets this:

```css
:root { --brand: #1a365d; }
h1 { color: var(--brand); }
```

Your stylesheet itself doesn't change. The page still loads all of it, without waiting for it, so the pages people visit next have all their styles.

A small page can matter on a visitor's first request. On a new connection, a server sends only part of a large file, then waits for an answer from the browser before it sends the rest. Many servers start with about 14 KB, and some start with more. If your compressed HTML is just over that limit, making it smaller saves that wait.

## Choosing which pages to prerender

A page is saved once, when you build your app. It works well for pages that look the same to everyone, like a home page or an about page.

It isn't a good fit for:

- Pages that depend on who is signed in
- Pages that show data that changes between builds
- Apps that use [`useHashRouting`](/reference/elm-land-json#app-router-usehashrouting)

If your page needs a moment to load something, use [`waitFor`](/reference/elm-land-json#app-build-advanced-prerender) to name an element that is only there when the page is ready.

::: tip What happens when Elm starts?

Elm draws the page again, and replaces most of the saved HTML with its own. If the first view is the same, visitors don't see a difference.

Buttons don't respond until Elm has started, and text typed into a prerendered input is lost. Links work right away.

:::

## Checking the result

Try these after a build:

1. __Turn off JavaScript__ in your browser's developer tools, and reload the page. You should still see it, with its styles.
2. __Visit a route you didn't prerender__, and reload. You should never see the home page first.
3. __Run [Lighthouse](https://developer.chrome.com/docs/lighthouse)__ before and after the change, and compare "First Contentful Paint".

::: tip Lighthouse scores change when your computer is busy

If your computer is running a build or many other programs, scores like "Total Blocking Time" get much worse, even though your site didn't change. Close other programs first, or test your live site with [PageSpeed Insights](https://pagespeed.web.dev), which runs on another computer.

:::

## Learn more

The [`app.build.advanced` reference](/reference/elm-land-json#app-build-advanced) explains every setting, including what to do when Chrome doesn't start in Docker or on a CI server.
