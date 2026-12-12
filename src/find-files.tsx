import { Action, ActionPanel, getPreferenceValues, Icon, List, type LaunchProps } from "@vicinae/api";
import { useEffect, useState } from "react";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { search, searchFolders, type Results } from "./search";

const home = homedir();

export default function FindFiles({ fallbackText }: LaunchProps) {
  const [scopes] = useState(() => {
    const { folders } = getPreferenceValues<{ folders?: string }>();
    return searchFolders(home, folders ?? "");
  });
  const [request, setRequest] = useState({ query: fallbackText ?? "", scope: "Home", live: false });
  const [response, setResponse] = useState<{
    request: typeof request;
    results?: Results;
    error?: string;
  }>();
  const { query, scope, live } = request;
  // Hide old rows and their actions on the very first render of a new request.
  const { results, error } = response?.request === request ? response : {};
  const ready = query.trim().length >= (live ? 1 : 3);
  const loading = ready && !results && !error;
  const source = live ? "Live" : "Indexed";

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const root = scope === "Home" ? home : join(home, scope);
    const timer = setTimeout(() => {
      search(root, query, live, controller.signal).then(
        data => { if (!controller.signal.aborted) setResponse({ request, results: data }); },
        err => { if (!controller.signal.aborted) setResponse({ request, error: err.message }); },
      );
    }, live ? 0 : 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [request, ready]);

  const refreshAction = !loading && query.trim() ? (
    <Action title="Search Live" icon={Icon.ArrowClockwise} shortcut="refresh"
      onAction={() => setRequest({ query, scope, live: true })} />
  ) : null;
  const title = !ready ? "Type at least 3 characters to search the index"
    : loading ? `Searching ${scope} · ${source}`
    : error ? `${source} search failed`
    : results?.partial ? "Search stopped early"
    : `No ${source.toLowerCase()} matches in ${scope}`;
  const hint = live ? "Press Enter to retry the live search."
    : "Press Enter to search live for new or unindexed files.";
  const description = loading ? "" : !query.trim() ? "Match words anywhere in a file or folder path."
    : error ? `${error} ${hint}` : hint;

  return (
    <List filtering={false} isLoading={loading} searchText={query}
      searchBarPlaceholder="Search files and folders by path…"
      onSearchTextChange={value => {
        if (value !== query) setRequest({ query: value, scope, live: false });
      }}
      searchBarAccessory={
        <List.Dropdown tooltip="Search folder" value={scope} onChange={value => {
          if (value !== scope) setRequest({ query, scope: value, live: false });
        }}>
          {scopes.map(name => <List.Dropdown.Item key={name} title={name} value={name} />)}
        </List.Dropdown>
      }
      actions={refreshAction && <ActionPanel>{refreshAction}</ActionPanel>}
    >
      {results?.hits.length ? (
        <List.Section title={results.partial ? `${source} · Partial results · Narrow your search` : source}>
          {results.hits.map(({ path, kind }) => (
            <List.Item key={path} id={path} title={basename(path)}
              subtitle={"~" + dirname(path).slice(home.length)}
              icon={kind === "link" ? Icon.Link : kind === "folder" ? Icon.Folder : Icon.BlankDocument}
              accessories={kind === "link" ? [{ text: "Symbolic link" }] : undefined}
              actions={
                <ActionPanel>
                  <Action.Open title="Open" target={path} />
                  <Action.ShowInFinder title="Reveal in Folder" path={path} />
                  <Action.CopyToClipboard title="Copy Path" content={path} shortcut="copy" />
                  {refreshAction}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : <List.EmptyView icon={Icon.MagnifyingGlass} title={title} description={description} />}
    </List>
  );
}
