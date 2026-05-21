import { describe, it, expect, beforeEach } from "vitest";
import { isUrlAllowed, getAllowedPatterns, setPatterns } from "./whitelist.js";

describe("whitelist", () => {
  beforeEach(() => {
    // Reset patterns before each test
    setPatterns([]);
  });

  describe("isUrlAllowed", () => {
    it("returns false when no patterns are configured", () => {
      expect(isUrlAllowed("https://example.com")).toBe(false);
    });

    it("matches an exact URL", () => {
      setPatterns(["https://example.com/page"]);
      expect(isUrlAllowed("https://example.com/page")).toBe(true);
      expect(isUrlAllowed("https://example.com/other")).toBe(false);
    });

    it("matches a wildcard at the end", () => {
      setPatterns(["https://docs.github.com/*"]);
      expect(isUrlAllowed("https://docs.github.com/en/actions")).toBe(true);
      expect(isUrlAllowed("https://docs.github.com/")).toBe(true);
      expect(isUrlAllowed("https://docs.github.com")).toBe(false); // no trailing slash
      expect(isUrlAllowed("https://github.com/foo")).toBe(false);
    });

    it("matches a wildcard in the middle", () => {
      setPatterns(["https://en.wikipedia.org/wiki/*/edit"]);
      expect(isUrlAllowed("https://en.wikipedia.org/wiki/Foo/edit")).toBe(true);
      expect(isUrlAllowed("https://en.wikipedia.org/wiki/Foo/Bar/edit")).toBe(true);
      expect(isUrlAllowed("https://en.wikipedia.org/wiki/Foo")).toBe(false);
    });

    it("matches multiple patterns (any match succeeds)", () => {
      setPatterns([
        "https://stackoverflow.com/*",
        "https://developer.mozilla.org/*",
      ]);
      expect(isUrlAllowed("https://stackoverflow.com/questions/123")).toBe(true);
      expect(isUrlAllowed("https://developer.mozilla.org/en-US/docs")).toBe(true);
      expect(isUrlAllowed("https://example.com")).toBe(false);
    });

    it("escapes regex special characters in patterns", () => {
      setPatterns(["https://example.com/path?query=value"]);
      expect(isUrlAllowed("https://example.com/path?query=value")).toBe(true);
      // Without escaping, ? would match 0 or 1 of previous char
      expect(isUrlAllowed("https://example.com/patquery=value")).toBe(false);
    });

    it("handles dots correctly (not as regex wildcards)", () => {
      setPatterns(["https://docs.github.com/*"]);
      // The dot in 'docs.github.com' should be literal, not match any char
      expect(isUrlAllowed("https://docsXgithub.com/foo")).toBe(false);
    });

    it("rejects URLs that are a prefix but don't fully match", () => {
      setPatterns(["https://example.com"]);
      expect(isUrlAllowed("https://example.com")).toBe(true);
      expect(isUrlAllowed("https://example.com/extra")).toBe(false);
      expect(isUrlAllowed("https://example.com.evil.com")).toBe(false);
    });
  });

  describe("getAllowedPatterns", () => {
    it("returns a copy of the patterns", () => {
      setPatterns(["https://a.com/*", "https://b.com/*"]);
      const patterns = getAllowedPatterns();
      expect(patterns).toEqual(["https://a.com/*", "https://b.com/*"]);
      // Modifying the returned array should not affect the internal state
      patterns.push("https://evil.com/*");
      expect(getAllowedPatterns()).toEqual(["https://a.com/*", "https://b.com/*"]);
    });

    it("returns empty array when no patterns set", () => {
      expect(getAllowedPatterns()).toEqual([]);
    });
  });

  describe("setPatterns", () => {
    it("replaces all existing patterns", () => {
      setPatterns(["https://a.com/*"]);
      expect(isUrlAllowed("https://a.com/foo")).toBe(true);

      setPatterns(["https://b.com/*"]);
      expect(isUrlAllowed("https://a.com/foo")).toBe(false);
      expect(isUrlAllowed("https://b.com/foo")).toBe(true);
    });
  });
});
