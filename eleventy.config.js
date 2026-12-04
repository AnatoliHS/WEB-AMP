const { DateTime } = require("luxon");
const pluginRss = require("@11ty/eleventy-plugin-rss");
const pluginSyntaxHighlight = require("@11ty/eleventy-plugin-syntaxhighlight");
const pluginBundle = require("@11ty/eleventy-plugin-bundle");
const pluginNavigation = require("@11ty/eleventy-navigation");
const { EleventyHtmlBasePlugin } = require("@11ty/eleventy");
const sectionizePlugin = require("./src/_plugins/eleventy-plugin-sectionize");
const fs = require("fs");
const path = require("path");

module.exports = function(eleventyConfig) {
  eleventyConfig.addPassthroughCopy({
    "./src/assets/": "/",
  });

  // Assets are copied as-is, never built as pages (otherwise the showcase site's index.html
  // was also rendered to /assets/showcase/..., a second copy with broken relative links)
  eleventyConfig.ignores.add("src/assets/**");

  eleventyConfig.addPlugin(sectionizePlugin);

  eleventyConfig.addTemplateFormats("md");
  
  // Every page uses the site layout unless it says otherwise
  eleventyConfig.addGlobalData("layout", "site/layout.njk");

  // Decap CMS admin: copied as-is, not built as a page
  eleventyConfig.addPassthroughCopy("src/admin");
  eleventyConfig.ignores.add("src/admin/**");

  // Case studies, in the order set in the CMS
  eleventyConfig.addCollection("caseStudies", collectionApi =>
    collectionApi.getFilteredByGlob("src/case-studies/*.md")
      .sort((a, b) => (a.data.order ?? 999) - (b.data.order ?? 999))
  );

  eleventyConfig.addFilter("excludeUrl", (items, url) => items.filter(item => item.url !== url));

  eleventyConfig.addShortcode("year", () => `${new Date().getFullYear()}`);

  // YouTube video ID from a watch, youtu.be, shorts or embed link (or a bare ID)
  eleventyConfig.addFilter("youtubeId", url => {
    const match = String(url || "").trim().match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})|^([\w-]{11})$/);
    return match ? (match[1] || match[2]) : "";
  });

  // After build, if outputting to dist, also mirror to _site (or vice versa)
  // so Cloudflare Pages succeeds whether Build Output Directory is set to 'dist' or '_site'.
  // Only on one-off builds: under --serve/--watch the copy can overlap a rebuild and fail
  eleventyConfig.on("eleventy.after", async ({ dir, runMode }) => {
    if (runMode !== "build") return;
    const outDir = dir.output;
    const targetDir = outDir === "dist" ? "_site" : (outDir === "_site" ? "dist" : null);
    if (targetDir && fs.existsSync(outDir)) {
      fs.cpSync(outDir, targetDir, { recursive: true });
    }
  });

  return {
    dir: {
      input: "src",
      includes: "_includes",
      data: "_data",
      output: process.env.ELEVENTY_OUTPUT || "dist",
    },
    markdownTemplateEngine: "liquid",
    htmlTemplateEngine: "njk",
  };
};
