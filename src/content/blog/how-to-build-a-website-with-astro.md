---
title: "Build Your First Website With Astro"
description: "Learn how to build a website with Astro, create pages and reusable components, style your design, improve SEO, and deploy your project."
pubDate: 2026-10-27
author: "Taha RB"
category: "Web Development"
draft: false
---

## Introduction

Building a website is one of the most useful skills you can learn online. You can create a personal portfolio, publish articles, showcase your projects, or build a business without depending entirely on third-party website builders.

But where should you start?

Astro is a web framework that makes building content-focused websites straightforward. It combines familiar technologies such as HTML, CSS, JavaScript, and Markdown with tools that help you organize and publish a complete website.

In this guide, you'll learn how to build your first website with Astro, from setting up your development environment to creating pages, reusable components, and a production build.

You don't need to be an experienced developer to follow along. Basic knowledge of HTML and CSS will help, but you can learn the remaining concepts as you build.

Let's get started.

## What Is Astro?

Astro is a web framework designed for websites where content and performance matter.

It works particularly well for:

- Personal websites and portfolios.
- Blogs and educational websites.
- Business and agency websites.
- Documentation and resource directories.
- Landing pages and marketing websites.

One of Astro's defining features is its approach to JavaScript. Astro renders components into HTML and sends minimal client-side JavaScript by default. You can add interactive elements when your website actually needs them.

For example, a blog article usually doesn't need to download a large JavaScript application just to display text, images, and links.

Astro also supports integrations with UI frameworks such as React, Vue, and Svelte, giving you flexibility when building more interactive features.

However, Astro isn't automatically the right choice for every project. Applications that rely heavily on real-time updates or complex client-side interactions may need a different architecture or additional tools.

For content-driven websites, Astro is an excellent framework to consider.

## Step 1: Install Node.js and a Code Editor

Before creating your website, you need a development environment.

### Install Node.js

Node.js allows you to run JavaScript tools outside a web browser. Astro uses it to manage dependencies and run development commands.

Visit the official website:

[Download Node.js](https://nodejs.org/)

Choose a version supported by your installed Astro version.

After installation, open your terminal and run:

```bash
node -v
npm -v
```

Both commands should display version numbers.

If they do, Node.js and npm are available on your computer.

### Install Visual Studio Code

Visual Studio Code is a code editor that helps you create files, navigate your project, and work with your code.

[Download Visual Studio Code](https://code.visualstudio.com/)

You can also install the official Astro extension for syntax highlighting and editor support.

Once these tools are installed, you're ready to create your first project.

## Step 2: Create an Astro Project

Open your terminal and run:

```bash
npm create astro@latest
```

Astro will guide you through creating a project.

Choose a project name, select a starter template, and follow the installation prompts.

For this tutorial, let's assume your project is named `my-astro-site`.

Move into the project directory:

```bash
cd my-astro-site
```

Start the development server:

```bash
npm run dev
```

Your terminal will display a local address, usually:

`http://localhost:4321/`

Open that address in your browser.

You should see your Astro website running locally.

The development server watches your files and updates the preview as you make changes. This lets you experiment with your website without deploying every modification.

### Understand the project structure

A typical Astro project contains files and directories similar to these:

```text
my-astro-site/
├── public/
├── src/
│   ├── components/
│   ├── layouts/
│   └── pages/
├── astro.config.mjs
├── package.json
└── tsconfig.json
```

Here's what the main directories do:

- `public/` stores assets that should be served directly, such as a favicon or robots.txt file.
- `src/components/` contains reusable interface elements.
- `src/layouts/` contains shared page structures.
- `src/pages/` defines your website's routes.
- `astro.config.mjs` contains Astro configuration.
- `package.json` records project dependencies and available commands.

You can add other directories as your project grows. The important thing to remember is that Astro uses files inside `src/pages/` to create routes.

## Step 3: Create Your Homepage

Open `src/pages/index.astro`.

Replace its starter content with this simple homepage:

```astro
---
const title = "Welcome to My Website";
const description = "A website built with Astro.";
---

<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width" />
    <meta name="description" content={description} />
    <title>{title}</title>
  </head>

  <body>
    <main>
      <h1>{title}</h1>

      <p>
        I'm learning to build useful websites with Astro.
      </p>

      <a href="/about">Learn more about me</a>
    </main>
  </body>
</html>

<style>
  body {
    margin: 0;
    padding: 48px 24px;
    background: #f6f2ea;
    color: #20201c;
    font-family: Arial, sans-serif;
    line-height: 1.7;
  }

  main {
    max-width: 760px;
    margin: 0 auto;
  }

  h1 {
    font-size: clamp(2rem, 5vw, 3.5rem);
    line-height: 1.15;
  }

  a {
    color: #84683b;
  }
</style>
```

Save the file and refresh your browser.

You now have a working homepage with a heading, introductory text, a navigation link, and basic styling.

### How does this code work?

Astro components have three main parts.

**Frontmatter:** The code between the opening and closing `---` markers runs outside the browser. It is useful for defining variables, importing components, and preparing content.

**Template:** The HTML-like section describes what appears on the page. Expressions such as `{title}` insert JavaScript values into the markup.

**Styles:** The `<style>` block contains CSS that controls the appearance of the component. Astro scopes component styles by default.

Understanding these three parts will make it much easier to work with Astro.

## Step 4: Add More Pages

Most websites need more than a homepage. You might want an About page, a Contact page, and a page showcasing your work.

Astro uses file-based routing. Create a file inside `src/pages/`, and Astro generates a route based on its filename.

For example:

```text
src/pages/
├── index.astro
├── about.astro
├── contact.astro
└── projects.astro
```

These files correspond to the following routes:

| File | Route |
|---|---|
| `index.astro` | `/` |
| `about.astro` | `/about` |
| `contact.astro` | `/contact` |
| `projects.astro` | `/projects` |

To create your About page, add `src/pages/about.astro`:

```astro
---
const title = "About Me";
---

<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width" />
    <title>{title}</title>
  </head>

  <body>
    <main>
      <h1>{title}</h1>

      <p>
        I build websites and explore technology,
        creativity, and personal growth.
      </p>

      <a href="/">Return home</a>
    </main>
  </body>
</html>
```

Visit `/about` in your browser to see the new page.

Remember that adding a link doesn't automatically create its destination. Every internal link should point to a route that exists or to a valid external URL.

As your website grows, you'll notice that repeating the same document structure across multiple pages becomes inconvenient.

That's where layouts and components come in.

## Step 5: Build Reusable Components

Imagine you have twenty pages, and each one needs the same navigation menu.

If you copy the navigation code into every page, changing one link later means editing twenty different files.

A reusable component solves this problem.

Create `src/components/Navbar.astro`:

```astro
<nav aria-label="Main navigation">
  <a href="/">Home</a>
  <a href="/about">About</a>
  <a href="/projects">Projects</a>
  <a href="/contact">Contact</a>
</nav>

<style>
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 24px;
    padding: 24px 0;
  }

  a {
    color: #20201c;
    text-decoration: none;
  }

  a:hover {
    color: #84683b;
  }
</style>
```

You can now import the component into another Astro file:

```astro
---
import Navbar from "../components/Navbar.astro";
---

<header>
  <Navbar />
</header>
```

Whenever you update `Navbar.astro`, every page that uses it receives the change.

You can use the same technique for buttons, cards, search boxes, featured articles, and other repeated interface elements.

## Step 6: Create a Shared Layout

Components handle individual pieces of your interface. Layouts provide the overall structure for pages.

A layout can contain your document metadata, navigation, footer, and the location where page-specific content appears.

Create `src/layouts/BaseLayout.astro`:

```astro
---
import Navbar from "../components/Navbar.astro";

interface Props {
  title: string;
  description?: string;
}

const {
  title,
  description = "Explore my website.",
} = Astro.props;
---

<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width" />
    <meta name="description" content={description} />
    <title>{title}</title>
  </head>

  <body>
    <Navbar />

    <main>
      <slot />
    </main>
  </body>
</html>
```

The `<slot />` marks where each page's unique content will appear.

You can now simplify your About page:

```astro
---
import BaseLayout from "../layouts/BaseLayout.astro";
---

<BaseLayout
  title="About Me"
  description="Learn about my work and interests."
>
  <h1>About Me</h1>
  <p>Welcome to my website.</p>
</BaseLayout>
```

Instead of maintaining the same HTML structure on every page, you maintain it in one layout.

This makes websites easier to update and helps keep your design consistent.

## Step 7: Make the Website Responsive

Your website should work well on mobile phones, tablets, and desktop screens.

Start by including the viewport metadata tag in your page's `<head>`:

```html
<meta name="viewport" content="width=device-width" />
```

Next, use flexible layouts instead of fixed widths.

For example:

```css
.content-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 24px;
}

img {
  max-width: 100%;
  height: auto;
}

@media (max-width: 768px) {
  .content-grid {
    grid-template-columns: 1fr;
  }
}
```

This CSS displays three columns on wider screens and one column on narrower screens.

Test your website at different screen sizes. Check that text remains readable, buttons are easy to tap, images fit their containers, and navigation doesn't overflow.

Responsive design is not an extra feature. It is part of building a website that people can use comfortably.

## Step 8: Organize Blog Content

If you want to publish articles regularly, plan how you'll manage your content.

Astro supports Markdown, MDX through an integration, and content collections. Content collections are especially useful when you have multiple articles with consistent metadata.

For example, you could organize your blog like this:

```text
src/
├── content/
│   └── blog/
│       ├── first-article.md
│       └── second-article.md
├── components/
├── layouts/
└── pages/
```

An article written in Markdown might look like this:

```md
---
title: "My First Article"
description: "An introduction to my new blog."
pubDate: 2026-10-27
author: "Taha RB"
---

## Introduction

Welcome to my first article.

I'm sharing what I learn as I build
projects and explore new ideas.
```

The metadata describes the article, while the Markdown below it contains the content readers see.

A content collection lets you define a schema for article metadata and retrieve entries programmatically. Your pages can then generate article listings and individual article routes from the collection.

This approach is useful for blogs, documentation, educational websites, and resource directories.

For a larger site, you can also organize articles by category, create related-content sections, and add internal links that help readers discover other relevant pages.

## Step 9: Improve SEO

Search engine optimization helps search engines understand your pages and helps visitors identify useful content.

Astro gives you control over the HTML, making it straightforward to implement SEO fundamentals.

### Write descriptive titles and descriptions

Each important page should have its own meaningful title and meta description.

For example:

```html
<title>Build Your First Website With Astro</title>

<meta
  name="description"
  content="Learn how to create Astro pages, build reusable components, improve SEO, and deploy your website."
/>
```

Write these descriptions for humans first. Search engines may use a different snippet in their results.

### Use clear headings

Give each page a descriptive main heading and organize the content with logical subheadings.

Headings should help readers understand the structure of your content, not simply make text larger.

### Add relevant internal links

Connect related pages when doing so helps readers.

For example, an Astro tutorial could link to your website performance guide, developer tools directory, or hosting resources.

Only link to pages that exist and are relevant to the topic.

### Optimize images

Compress large images, use appropriate dimensions, and provide meaningful alternative text when images convey information.

### Create a sitemap

Astro offers a sitemap integration that can generate a sitemap for eligible routes in a static build.

A sitemap helps search engines discover URLs, but it doesn't guarantee indexing or rankings.

Remember that technical SEO is only one part of organic growth. Content quality, usefulness, competition, and overall website quality also matter.

## Step 10: Build and Deploy Your Website

Once your website is ready, create a production build.

Run:

```bash
npm run build
```

Astro will compile your project and report errors it encounters.

For a typical static project, the generated files are placed in the `dist/` directory.

You can preview the production build locally with:

```bash
npm run preview
```

Before deploying, verify that your pages render correctly and your assets load as expected.

### Choose a hosting platform

Astro can be deployed to several hosting providers. Your choice depends on whether your website is static or requires server-side rendering.

For a simple blog or portfolio, static hosting may be enough. If your site requires server-side functionality, choose a compatible adapter and deployment environment.

If you use Cloudflare, consult the current Astro deployment documentation for the configuration that matches your project.

Before launching, check that:

- All important routes work.
- Navigation links point to valid destinations.
- Images and fonts load correctly.
- Titles and descriptions are accurate.
- The mobile layout is usable.
- Forms and interactive features work.
- HTTPS is enabled on your domain.
- The production build finishes without errors.

A successful build is an important milestone, but you should also test the deployed website in a browser.

## Common Mistakes to Avoid

Learning web development becomes easier when you recognize common mistakes early.

**Adding too many dependencies.** Start with Astro's built-in capabilities and introduce additional frameworks only when they solve a real problem.

**Repeating the same code.** Use components for repeated interface elements and layouts for shared page structures.

**Ignoring mobile users.** Test responsive behavior throughout development instead of leaving it until launch.

**Focusing on appearance before structure.** Plan the pages, navigation, and content before spending too much time on decorative details.

**Forgetting SEO basics.** Use descriptive titles, meaningful headings, relevant internal links, and accessible markup.

**Deploying without testing.** Run a production build and test important pages before publishing.

Your first website doesn't need to be complicated. It needs to be useful, reliable, and easy to improve.

## Frequently Asked Questions

### Is Astro good for beginners?

Yes. If you understand basic HTML and CSS, Astro is approachable because its component syntax resembles HTML. You can learn JavaScript as your projects become more advanced.

### Do I need React to use Astro?

No. Astro components work without React or another client-side UI framework. You can add supported integrations if your project needs more complex interactive features.

### Is Astro free?

Astro is an open-source framework. You may still pay for hosting, a domain, premium services, or other tools used by your website.

### Can I build a blog with Astro?

Yes. Astro supports blogs and other content-focused websites. You can organize articles using Markdown, MDX with the appropriate integration, or content collections.

### Is Astro good for SEO?

Astro provides useful foundations for SEO through HTML rendering and control over page metadata. Search visibility still depends on content quality, technical implementation, competition, and other factors.

### Can I use Astro with WordPress?

Yes. You can use WordPress as a content management system and retrieve content through its APIs while Astro powers the frontend. This requires additional configuration.

### Can I deploy an Astro website to Cloudflare?

Yes. Astro supports Cloudflare deployment options. The exact setup depends on whether your website is static or requires server-side functionality.

### Should I choose Astro or WordPress?

Choose based on your goals. WordPress offers a familiar publishing interface and a large plugin ecosystem. Astro provides greater control over a code-based frontend and works particularly well for content-focused sites. Both can support successful websites.

## Conclusion

Building a website with Astro is an opportunity to learn how modern websites work while creating something useful.

Start with a simple project. Learn how pages, components, and layouts fit together. Then improve the design, organize your content, add SEO fundamentals, and deploy your work.

You don't need to master every feature before you begin. Each project will teach you something new, and each improvement will make the next one easier.

The most valuable step is turning what you learn into something people can actually use.

**Ready to start building?** Visit the [official Astro documentation](https://docs.astro.build/en/getting-started/) and create your first project.

---

### Further Reading

Explore these related topics on TahaRb.com as you build your skills:

- Website performance and optimization.
- Useful AI tools for developers and creators.
- Productivity tools for managing projects.
- Website hosting and deployment resources.
