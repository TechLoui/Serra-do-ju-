export const siteData = fetch("/api/site-data")
  .then((r) => {
    if (!r.ok) throw new Error();
    return r.json();
  })
  .catch(() => fetch("/site-defaults.json").then((r) => r.json()));
