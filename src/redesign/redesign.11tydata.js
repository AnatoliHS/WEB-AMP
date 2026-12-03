// Redesign preview: a full second version of the site under /redesign/, built side by side with the live pages
// for comparison. It has its own layout, stylesheet (/redesign/rd.css) and script (/redesign/rd.js), so nothing
// here touches the current pages. Every page is kept out of search (noindex) and out of the sitemap and collections.
module.exports = {
  layout: "redesign/layout.njk",
  noindex: true,
  eleventyExcludeFromCollections: true,
  hideFooterCta: true,
};
