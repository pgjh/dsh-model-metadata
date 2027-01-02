#!/usr/bin/env node
/**
 * panel.mjs (test) — the Settings → Models panel, verified without a browser.
 *
 * Three things are checked:
 *   1. `buildMatrix` reports what the chain matched for every configured model;
 *   2. a write produces ops that preserve keys the panel does not own, delete the
 *      fields the user cleared, and never touch the capacity pair — those two
 *      belong to the shipped editor's own 容量 disclosure;
 *   3. the client bundle loads through the real `window.__ModuleLoader__` shape,
 *      registers into `settings.models.provider-card` without rendering a block of
 *      its own, and its helpers agree with the host's `panel.mjs` — the two halves
 *      must not drift.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { installedManifest, homePatchRow } from "../packaging.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { loadBundle, reactShim, sandbox, suite, walkElements } from "./harness.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = process.env.DSH_CATALOG_FALLBACK_PLUGIN ?? join(HERE, "..", "lib/index.mjs");
const CLIENT = join(dirname(PLUGIN), "client.js");
const { expect, finish } = suite("settings panel");

/* 1 + 2: the host-side builders. */
const panel = await import(pathToFileURL(join(dirname(PLUGIN), "panel.mjs")).href);
const providers = {
	"my-gateway": {
		displayName: "my-gateway",
		api: "openai-responses",
		models: [
			{ id: "probe/glm-5.3", name: "probe/glm-5.3" },
			{ id: "probe/glm-5v-turbo", name: "probe/glm-5v-turbo", compat: { supportsStore: false } },
			{ id: "probe/qwen-3.8-max", name: "probe/qwen-3.8-max" }
		]
	}
};
const inspect = (id) => id === "probe/qwen-3.8-max"
	? { id, candidates: [], cataloguedUnder: [], chosen: undefined, nearby: [{ id: "qwen3.8-max-plus", route: "qwen-token-plan", source: "pi-ai-catalog", contextWindow: 262144 }] }
	: { id, candidates: [], cataloguedUnder: [], chosen: { route: id === "probe/glm-5.3" ? "zai" : "zai-coding-cn", source: "pi-ai-catalog", contextWindow: 1000000, maxTokens: 131072, reasoning: true, input: ["text", "image"] } };

const matrix = panel.buildMatrix(providers, inspect);
expect("matrix lists the configured route", matrix.routes.map((route) => route.route), ["my-gateway"]);
expect("matrix lists every model", matrix.routes[0].models.map((row) => row.id), ["probe/glm-5.3", "probe/glm-5v-turbo", "probe/qwen-3.8-max"]);
expect("an unmatched model is reported as unmatched", matrix.routes[0].models[2].matched, undefined);
expect("an unmatched model carries its near neighbours for the hint line", [matrix.routes[0].models[2].nearby?.[0]?.id, matrix.routes[0].models[2].nearby?.length], ["qwen3.8-max-plus", 1]);
expect("a matched model carries no near-neighbour noise", matrix.routes[0].models[0].nearby, undefined);
expect("a matched model carries its verdict and source", [matrix.routes[0].models[1].matched.route, matrix.routes[0].models[1].matched.input], ["zai-coding-cn", ["text", "image"]]);
expect("nothing is declared yet", matrix.routes[0].models[0].declared, {});
expect("the stored entry travels with the row", matrix.routes[0].models[1].stored.compat, { supportsStore: false });

const edited = panel.applyChoice(matrix.routes[0].models[1].stored, { contextWindow: 200000, maxTokens: undefined, reasoningEfforts: { low: "low" }, input: ["text", "image"] });
expect("an edit keeps keys the panel does not own", edited.compat, { supportsStore: false });
expect("an edit writes the two fields upstream has no control for", [edited.reasoningEfforts, edited.input], [{ low: "low" }, ["text", "image"]]);
expect("the capacity pair is left to the shipped 容量 disclosure, never rewritten here", [edited.contextWindow, "maxTokens" in edited], [undefined, false]);
expect("a capacity the panel did not touch survives untouched", panel.applyChoice({ id: "x", contextWindow: 262144, maxTokens: 32768 }, {}).contextWindow, 262144);
expect("clearing every editable field leaves the rest of the entry", Object.keys(panel.applyChoice({ id: "x", name: "x", contextWindow: 1 }, {})), ["id", "name", "contextWindow"]);
expect("the payload names what is reportable and what is editable", [matrix.fields, matrix.editable], [["contextWindow", "maxTokens", "reasoningEfforts", "input"], ["reasoningEfforts", "input"]]);
expect("a write writes the whole model array of one route", panel.buildOps("my-gateway", [edited]), [{ op: "set", path: ["providers", "my-gateway", "models"], value: [edited] }]);

/* 3: the client bundle, loaded through the shape DSH's client runtime uses. */
/* The manifest is the package root's now, not the entry's directory: `lib/` holds
 * only sources, the package metadata lives one level up. */
const manifest = JSON.parse(readFileSync(join(HERE, "..", "package.json"), "utf8"));
expect("the manifest points the client module system at the bundle", [manifest.exports?.["./client"], manifest.dsh?.client?.platform], ["./lib/client.js", "web"]);
/* The npm/git install route: a bundle patch that registers the plugin row itself. */
expect("the package ships its own patch layer and publishes the files it needs", [manifest.dsh?.bundle?.patch, manifest.files?.includes("cordis.patch.yml")], ["./cordis.patch.yml", true]);
/* The local flat install route: same identity, entry points re-pointed. */
const flat = installedManifest(manifest);
expect("a flat install re-points the entry points at the files it actually has", [flat.exports["./client"], flat.exports["."], flat.name, flat.dsh?.client?.platform], ["./client.js", "./index.mjs", manifest.name, "web"]);
expect("and the home patch row loads that layout's entry", homePatchRow("/home/u/.dsh/plugins/" + manifest.name, manifest.name), { id: manifest.name, name: `/home/u/.dsh/plugins/${manifest.name}/index.mjs` });
expect("the client half declares the page it extends", manifest.dsh?.client?.inject?.includes("@deepseek-ai/dsh-client-ui-settings-models"), true);
const { registration, exportsOf, required } = await loadBundle(CLIENT);
/* The name is load-bearing: the client module system rejects a bundle that registers
 * under anything other than its package name, so derive it rather than hardcode it. */
expect("the bundle registers itself under the package's own name", [registration?.id, typeof registration?.factory], [manifest.name, "function"]);
{
	/* `locale` is declared so the fused cells can follow the Settings page's language;
	 * the bundle still works when the service is absent (see the dictionary assertions). */
	expect("the client plugin declares its services", exportsOf.inject, ["slots", "remote", "locale"]);
	/* The picker must be DSH's own dropdown: a platform <select> is what the owner
	 * saw opening the operating system's radio sheet on mobile. */
	expect("the bundle loads DSH's primitives and a React root to draw into", required.includes("@deepseek-ai/dsh-client-ui-primitives") && required.includes("react-dom/client"), true);
	expect("the client plugin has an apply", typeof exportsOf.apply, "function");

	/* Drive the registration the slot API performs, then compare the twins. */
	const client = exportsOf.__test;
	const slotCalls = [];
	const fakeSettings = { mutate: () => ({ ok: true }) };
	const ctx = {
		slots: { inject: (name, callback) => callback(), register: (options, component) => slotCalls.push({ options, component }) },
		remote: { settings: fakeSettings },
		/* What DSH 0.4's Cordis returns for the renamed associated key. */
		get: (name) => (name === "remote:settings" || name === "remote.settings" ? fakeSettings : undefined)
	};
	exportsOf.apply(ctx);
	expect("it registers into the provider-card seat, keyed by the settings namespace", [slotCalls[0]?.options.name, slotCalls[0]?.options.key], ["settings.models.provider-card", "llm-pi-ai"]);
	expect("the registered cell renders an element", typeof slotCalls[0]?.component, "function");
	/* The seat hands owner props in; the cell must read its route from them and
	 * render nothing but a hint line for a card that has no route id yet. */
	const cell = slotCalls[0]?.component;
	const element = cell({ provider: { provider: "panel-probe", displayName: "probe", settingsNs: "llm-pi-ai" }, configured: true });
	const view = element?.type?.(element.props);
	expect("the card gets nothing visible of its own: two hidden markers, no block", [view?.type, view?.children?.length, view?.children?.map((child) => child === null ? null : child.props?.style?.display)], [Symbol.for("react.fragment"), 3, ["none", "none", null]]);
	const blank = cell({});
	expect("a card with no route id renders nothing", blank?.type?.(blank.props), null);
	/* DSH 0.4 renamed the associated key to `remote:settings`; DSH 0.3 only knows
	 * `remote.settings`. The client resolves either at use time rather than failing
	 * to activate on one of the two releases. */
	expect("the client reads the settings namespace across 0.3's dot key and 0.4's colon key", [client.remoteSettingsOf({ get: (name) => (name === "remote:settings" ? fakeSettings : undefined) }) === fakeSettings, client.remoteSettingsOf({ get: (name) => (name === "remote.settings" ? fakeSettings : undefined) }) === fakeSettings, element?.props?.remote?.settings === fakeSettings], [true, true, true]);

	expect("twins: managed fields", [client.PANEL_FIELDS, client.EDITABLE_FIELDS], [panel.PANEL_FIELDS, panel.EDITABLE_FIELDS]);
	expect("twins: the settings namespace is spelled once, not twice", client.NS, panel.SETTINGS_NAMESPACE);
	/* Both dictionaries must cover the same keys: a missing translation shows as a raw
	 * key in the UI, and the fallback language is the one that hides it. */
	expect("twins: every string is translated in both languages", [Object.keys(client.zh).filter((key) => !(key in client.en)), Object.keys(client.en).filter((key) => !(key in client.zh))], [[], []]);
	/* And nothing is left in the dictionary after the code stopped using it: a key
	 * appears twice when it is only ever defined (once per language), and a third time
	 * wherever it is read. */
	const bundleSource = readFileSync(CLIENT, "utf8");
	expect("twins: no dictionary key is orphaned", Object.keys(client.zh).filter((key) => bundleSource.split(`"${key}"`).length - 1 < 3), []);
	expect("twins: no capacity parser is exported — this half has no capacity input", client.parseCapacity, undefined);
	expect("twins: the capacity line the test used to pin is gone with the dead code", client.capacityLine, undefined);
	expect("twins: capacity spells exactly when it can, and says 约 when it cannot",
		[client.formatCapacity(1000000), client.formatCapacity(200000), client.formatCapacity(131072), client.formatCapacity(262144), client.formatCapacity(32768), client.formatCapacity(123456), client.formatCapacity(1048576), client.formatCapacity(undefined)],
		["1M", "200K", "128K", "256K", "32K", "约 123K", "1M", ""]);
	/*
	 * The two strings that are not digits — the approximate capacity and the list
	 * separator — used to be Chinese literals in the code, so the English page showed
	 * `约 123K` and `a、b、c`. `apply()` is what installs the page's translator, so this
	 * second call is the "the Settings page is in English" case.
	 */
	exportsOf.apply({ ...ctx, locale: { register: () => () => {}, bind: () => (key) => client.en[key] } });
	expect("with English selected the approximate capacity is English", client.formatCapacity(123456), "~123K");
	const english = client.readoutOf({ id: "gw/unknown", declared: {}, nearby: [{ id: "sibling-a" }, { id: "sibling-b" }] });
	expect("and the sibling list is joined the English way", [english.includes("sibling-a, sibling-b"), english.includes("、")], [true, false]);
	expect("with the capacity fields named in English too", english.includes("context window") && english.includes("max output tokens"), true);
	/*
	 * The memo is the only thing keeping a keystroke in one row from re-rendering every
	 * cell of the card, and it compares `choice` by identity — so the choice a row derives
	 * from its declaration has to keep that identity between renders.
	 */
	const derive = client.chooseByRow();
	const memoRow = { id: "gw/memo", declared: {} };
	expect("a row's derived choice keeps its identity", derive(memoRow) === derive(memoRow), true);
	expect("a different row gets its own", derive(memoRow) === derive({ id: "gw/other", declared: {} }), false);
	/* One `classes` object for both prop sets: the comparator compares every prop by
	 * reference, so the thing under test here is the choice's identity, not this test's. */
	const memoClasses = {};
	const memoProps = (choice) => ({ row: memoRow, choice, classes: memoClasses, message: undefined, busy: false, dirty: false });
	expect("so the memo skips a cell nothing changed for", client.MemoCell.compare(memoProps(derive(memoRow)), memoProps(derive(memoRow))), true);
	expect("and re-renders one whose choice was rebuilt", client.MemoCell.compare(memoProps(derive(memoRow)), memoProps({ ...derive(memoRow) })), false);
	/* Back to the language the bundle falls back to: the twins assertions below are written
	 * against the dictionary that answers when the page offers no locale service. */
	exportsOf.apply({ ...ctx, locale: { register: () => () => {}, bind: () => (key) => client.zh[key] } });
	expect("twins: level parsing", [client.parseLevels("low, high, max").value, client.parseLevels("false").value, client.parseLevels("off").value, client.parseLevels("nope").error !== undefined], [{ low: "low", high: "high", max: "max" }, false, { off: null }, true]);
	/* A named level with no value is a mistake for every level, `off=` included: it used
	 * to be read as "send nothing" while `low=` errored, so the odd one out was silent. */
	expect("twins: an empty wire value errors for every level", [client.parseLevels("off=").error !== undefined, client.parseLevels("low=").error !== undefined, client.parseLevels("off=none").value], [true, true, { off: "none" }]);
	expect("twins: level spelling", client.formatLevels({ off: null, low: "low", high: "HIGH" }), "off, low, high=HIGH");
	expect("twins: every preset the menu offers round-trips through the parser", client.LEVEL_PRESETS.map(([value]) => value === "" || client.parseLevels(value).error === undefined), [true, true, true, true, true, true]);
	expect("twins: the menu label spells a declaration no preset holds", [client.levelLabel(""), client.levelLabel("low, medium, high"), client.levelLabel("medium=medium_custom")], ["跟随自动匹配", "低 / 中 / 高", "自定义：medium=medium_custom"]);
	const twins = client.mergeRow({ id: "x", compat: { a: 1 }, contextWindow: 262144, maxTokens: 32768 }, { levels: "", vision: "follow" });
	expect("twins: merge matches the host's rule", twins, panel.applyChoice({ id: "x", compat: { a: 1 }, contextWindow: 262144, maxTokens: 32768 }, { reasoningEfforts: undefined, input: undefined }));
	expect("twins: the merged row keeps the foreign key and the capacity it did not edit", [twins.compat, twins.contextWindow, twins.maxTokens], [{ a: 1 }, 262144, 32768]);
	expect("twins: a declaration survives the round trip through the control", client.formatLevels(client.mergeRow({ id: "probe/qwen-3.8-max" }, { levels: "off, low, high", vision: "on" }).reasoningEfforts), "off, low, high");
	expect("twins: a declaration the presets do not spell is kept for editing", client.presetOf("medium=medium_custom"), client.CUSTOM);

	/* A payload for a different route must not be mistaken for this card's: a host
	 * older than the request filter answers every route at once. */
	const stalePayload = { routes: [{ route: "my-gateway", models: [{ id: "probe/glm-5.3" }] }, { route: "other-gateway", models: [{ id: "sentinel" }] }] };
	expect("the card picks its own route out of a full payload", client.routeIn(stalePayload, "other-gateway").models[0].id, "sentinel");
	expect("and finds nothing (rather than another route) when it is absent", client.routeIn(stalePayload, "deepseek-official"), undefined);
	expect("an empty payload is not a crash", client.routeIn(undefined, "my-gateway"), undefined);

	/*
	 * Keeping the payload in step with the editor: a row the payload cannot answer
	 * for must cause exactly one refetch, and no refetch is ever asked for while
	 * every row is answerable — that is what made a newly added model render no
	 * controls at all until the page was reloaded.
	 */
	const known = new Set(["probe/glm-5.3"]);
	expect("a row the payload knows needs no refetch", client.reloadKeyFor(["probe/glm-5.3"], known, ""), "");
	expect("an unknown row asks for one, keyed by the whole row set", client.reloadKeyFor(["probe/glm-5.3", "probe/added"], known, ""), "probe/added\u0000probe/glm-5.3");
	expect("asking again for the same row set is not a loop", client.reloadKeyFor(["probe/added", "probe/glm-5.3"], known, "probe/added\u0000probe/glm-5.3"), "");
	expect("a second added row asks once more", client.reloadKeyFor(["probe/added", "probe/second"], known, "probe/added"), "probe/added\u0000probe/second");
	expect("an empty editor asks for nothing", client.reloadKeyFor([], known, ""), "");
	expect("rows with an empty id are not rows yet", client.reloadKeyFor(["", ""], known, ""), "");
	/*
	 * Unsaved rows (a new row, or a row renamed while its draft is still open) are
	 * named to the host as repeated `draft=` parameters, which the host inspects
	 * read-only. No drafts means the plain route URL, as before.
	 */
	const baseMatrixUrl = "/model-metadata/matrix?provider=panel-probe";
	expect("drafts: no unsaved ids keeps the plain matrix URL", client.draftUrl(baseMatrixUrl, []), baseMatrixUrl);
	expect("drafts: each unsaved id is appended encoded, including spaces and non-ASCII", client.draftUrl(baseMatrixUrl, ["probe/a b", "probe/中文", ""]), `${baseMatrixUrl}&draft=probe%2Fa%20b&draft=probe%2F%E4%B8%AD%E6%96%87`);
	expect("drafts: a repeated id is requested once", client.draftUrl(baseMatrixUrl, ["probe/a", "probe/a"]), `${baseMatrixUrl}&draft=probe%2Fa`);
	expect("drafts: the query stays within its byte budget", client.draftUrl(baseMatrixUrl, ["probe/ok", "x".repeat(6000)]), `${baseMatrixUrl}&draft=probe%2Fok`);

	/* The fusion contract, held against the primitives the cells actually use: the
	 * chain's verdict is reported, the capacity 容量 cannot show is spelled, and a
	 * row is dirty only once it differs from what settings declares. */
	const matched = { id: "probe/glm-5.3", declared: {}, matched: { route: "zai", contextWindow: 1000000, maxTokens: 131072, reasoning: true, input: ["text", "image"] } };
	const unmatchedRow = { id: "probe/qwen-3.8-max", declared: { reasoningEfforts: { low: "low" }, input: ["text"] }, matched: undefined };
	expect("cells: the chain's verdict is reported incl. the capacity 容量 cannot show", client.readoutOf(matched), "自动匹配：zai · 1M / 输出 128K · 有推理等级 · 视觉");
	expect("cells: the readout names the offered levels when the host supplies them", client.readoutOf({ id: "probe/glm-5.3", declared: {}, matched: { ...matched.matched, levels: ["off", "low", "high", "max"] } }), "自动匹配：zai · 1M / 输出 128K · 有推理等级（off / low / high / max） · 视觉");
	expect("cells: a declared row says so, on top of the match", client.readoutOf({ id: "x", declared: { reasoningEfforts: { low: "low" }, input: ["text"] }, matched: matched.matched }), "自动匹配：zai · 1M / 输出 128K · 有推理等级 · 视觉 · 已声明推理等级 low · 已声明视觉 关闭");
	expect("cells: an unmatched row says capacity must be typed into 容量", client.readoutOf(unmatchedRow).startsWith("无匹配"), true);
	expect("cells: capacity provenance is named, so 容量's route default cannot mislead", [client.capacityText(matched.matched), client.readoutOf(unmatchedRow).startsWith("无匹配"), client.readoutOf(unmatchedRow).includes("容量")], ["1M / 输出 128K", true, true]);
	expect("cells: both capacity fields can share a separate vendor", client.capacityText({ contextWindow: 1050000, maxTokens: 128000, fieldRoutes: { contextWindow: "models.dev:openai", maxTokens: "models.dev:openai" } }), "1050K / 输出 128K (models.dev:openai)");
	expect("cells: a partial override labels only its own field", client.capacityText({ contextWindow: 64000, maxTokens: 128000, fieldRoutes: { contextWindow: "models.dev:probe" } }), "64K (models.dev:probe) / 输出 128K");
	expect("cells: nothing is dirty until it differs from the declaration", [client.isDirty(matched, { levels: "", vision: "follow" }), client.isDirty(matched, { levels: "low", vision: "follow" }), client.isDirty(unmatchedRow, { levels: "low", vision: "off" })], [false, true, false]);
	expect("cells: a declared row starts on its own declaration, not on the match", [client.initialChoice(unmatchedRow).levels, client.presetOf(client.initialChoice(unmatchedRow).levels), client.initialChoice(unmatchedRow).vision], ["low", client.CUSTOM, "off"]);
	/* The cell as rendered: the whole point of the rework is that nothing here is a
	 * platform control any more. Walk the element tree the React shim produced. */
	const walk = (node, visit) => {
		for (const element of walkElements(node)) visit(element);
	};
	const nodes = [];
	const bareRow = { id: "probe/glm-5.3", declared: {}, matched: { route: "zai", contextWindow: 1000000, maxTokens: 131072, reasoning: true, input: ["text", "image"] } };
	walk(client.Cell({ row: bareRow, choice: client.initialChoice(bareRow), classes: { control: "page-input" }, message: undefined, busy: false, dirty: false, onChoice: () => {}, onCommit: () => {} }), (node) => nodes.push(node));
	/* A Menu element is identified by its props: the component is DSH's, not ours. */
	const isMenu = (node) => node.props !== undefined && node.props.items !== undefined && node.props.anchor !== undefined;
	const types = nodes.map((node) => node.type);
	expect("cells: nothing in the cell is a platform control", types.some((type) => type === "select" || type === "option"), false);
	expect("cells: both pickers are DSH's Menu", nodes.filter(isMenu).length, 2);
	expect("cells: the menu escapes the card's scroll container", nodes.filter(isMenu).every((node) => node.props.portal === true), true);
	expect("cells: a picker announces that it opens a menu, and whether it is open", (() => { const trigger = nodes.filter(isMenu)[0].props.anchor.props; return [trigger["aria-haspopup"], trigger["aria-expanded"]]; })(), ["menu", false]);
	/* DSH 0.2.1 exports IconChevronDownOutlineRegular instead of the old
	 * IconChevronDownOutline14; reading only the old name left the type undefined and
	 * every row fell into its error boundary ("此行的元数据控件加载失败"). */
	const caretCount = (node) => {
		let count = 0;
		for (const element of walkElements(node)) if (element?.type?.isChevron === true) count++;
		return count;
	};
	expect("cells: each picker draws exactly one DSH caret", nodes.filter(isMenu).map((node) => caretCount(node.props.anchor)), [1, 1]);
	expect("cells: the row's status line is a live region a screen reader will read", (() => { const note = nodes.find((node) => node.type === "p"); return [note.props.role, note.props["aria-live"], note.props.tabIndex]; })(), ["status", "polite", -1]);
	const levelMenu = nodes.find((node) => isMenu(node) && node.props.items.some((item) => item.id === client.CUSTOM));
	expect("cells: the level menu carries the presets, a separator and 自定义…", [levelMenu.props.items.length, levelMenu.props.items.at(-1), levelMenu.props.items.at(-2).type], [client.LEVEL_PRESETS.length + 2, { id: client.CUSTOM, label: "自定义…" }, "separator"]);
	expect("cells: the menu marks what is currently chosen", [levelMenu.props.selectedId, levelMenu.props.open], ["", false]);
	expect("cells: the trigger is the page's own input widget", levelMenu.props.anchor.props.className, "page-input");
	expect("cells: the chain's verdict is printed under the pickers", nodes.some((node) => node.type === "p" && String(node.children?.[0] ?? "").startsWith("自动匹配：zai")), true);
	expect("cells: an untouched row offers no write button", nodes.some((node) => node.type === "button" && node.children?.[0] === "写入"), false);
	const dirtyRow = client.Cell({ row: bareRow, choice: { levels: "low", vision: "follow" }, classes: { control: "page-input", action: "page-button" }, message: undefined, busy: false, dirty: true, onChoice: () => {}, onCommit: () => {} });
	const dirtyNodes = [];
	walk(dirtyRow, (node) => dirtyNodes.push(node));
	const write = dirtyNodes.find((node) => node.type === "button" && node.children?.[0] === "写入");
	expect("cells: a changed row offers the write button, styled as the page's own", [write !== undefined, write.props.className, write.props.style], [true, "page-button", undefined]);
	expect("cells: choosing 自定义… reveals the text field instead of a platform input", client.LEVEL_PRESETS.every(([value]) => value !== client.CUSTOM), true);

	/*
	 * The row DOM is the one contract a client plugin cannot import: it reads the page it
	 * is injected into. DSH 0.2.1 drew a row as `[id input, name input, 模型选项, 删除]`;
	 * 0.2.2 prepends a drag handle and wraps both text inputs in <label>s, so the id input
	 * stopped being the row's first child and every fused cell stopped mounting ("自动匹配
	 * 不见了"). DSH 0.3.0 folds each row into a `[data-row-key]` entry whose summary span
	 * carries the id while folded and whose inputs only exist while unfolded; 0.4.0 keeps
	 * that entry and puts its row grid in a nested `modelRow`. These fixtures are the
	 * shapes, reduced to what the watcher reads: it takes the grid the toggle sits in, so
	 * the 0.4.0 nesting does not move the cell off its row.
	 */
	const fakeElement = (tag, options = {}) => {
		const node = {
			tagName: tag.toUpperCase(),
			children: options.children ?? [],
			value: options.value,
			textContent: options.text ?? "",
			attributes: options.attributes ?? {},
			parentElement: null,
			firstElementChild: null
		};
		node.getAttribute = (name) => (name in node.attributes ? node.attributes[name] : null);
		node.hasAttribute = (name) => name in node.attributes;
		node.closest = (selector) => {
			for (let current = node; current !== null; current = current.parentElement) if (fakeMatches(current, selector)) return current;
			return null;
		};
		node.querySelectorAll = (selector) => {
			const hits = [];
			const visit = (current) => {
				for (const child of current.children) {
					if (fakeMatches(child, selector)) hits.push(child);
					visit(child);
				}
			};
			visit(node);
			return hits;
		};
		for (const child of node.children) child.parentElement = node;
		node.firstElementChild = node.children[0] ?? null;
		return node;
	};
	const fakeMatches = (node, selector) => {
		if (selector === "button[aria-expanded]") return node.tagName === "BUTTON" && node.hasAttribute("aria-expanded");
		if (selector === `[${client.CELL_ATTR}]`) return node.hasAttribute(client.CELL_ATTR);
		if (selector === "[data-row-key]") return node.hasAttribute("data-row-key");
		if (selector === 'input[type="text"]') return node.tagName === "INPUT" && node.getAttribute("type") === "text";
		throw new Error(`the fake DOM does not know the selector "${selector}"`);
	};
	/* A control of ours: a Menu trigger with aria-expanded, inside our own cell. It must
	 * never be counted as a model row's disclosure. */
	const ourCell = fakeElement("div", { attributes: { [client.CELL_ATTR]: "" }, children: [fakeElement("button", { attributes: { "aria-expanded": "false" } })] });

	const legacyId = fakeElement("input", { attributes: { type: "text" }, value: "probe/legacy" });
	const legacyToggle = fakeElement("button", { attributes: { "aria-expanded": "true" } });
	const legacyRow = fakeElement("div", { children: [legacyId, fakeElement("input", { attributes: { type: "text" }, value: "legacy" }), legacyToggle, fakeElement("button")] });
	const legacyEntry = fakeElement("div", { children: [legacyRow, fakeElement("div", { children: [fakeElement("input", { attributes: { type: "text", inputMode: "numeric" } })] }), ourCell] });
	const legacyCard = fakeElement("li", { children: [legacyEntry] });

	const modernIdInput = fakeElement("input", { attributes: { type: "text" }, value: "qwenclaw/deepseek-v4-flash-0731" });
	const modernToggle = fakeElement("button", { attributes: { "aria-expanded": "true" } });
	const modernRow = fakeElement("div", { children: [
		fakeElement("button", { attributes: { "aria-label": "拖拽排序" } }),
		fakeElement("label", { children: [modernIdInput] }),
		modernToggle,
		fakeElement("button"),
		fakeElement("label", { children: [fakeElement("input", { attributes: { type: "text" }, value: "deepseek-v4-flash-0731" })] })
	] });
	const modernEntry = fakeElement("div", { children: [modernRow, fakeElement("div", { children: [fakeElement("fieldset")] }), ourCell] });
	const modernCard = fakeElement("li", { children: [modernEntry] });

	/* DSH 0.3.0 and 0.4.0, folded: [data-row-key] entry -> grip span + row grid -> summary + toggle + delete. */
	const folded30Id = fakeElement("span", { text: "cpa/model-folded" });
	const folded30Toggle = fakeElement("button", { attributes: { "aria-expanded": "false", "aria-label": "模型选项 1" } });
	const folded30Row = fakeElement("div", { children: [
		fakeElement("div", { children: [folded30Id] }),
		folded30Toggle,
		fakeElement("button", { attributes: { "aria-label": "删除模型 1" } })
	] });
	const folded30Entry = fakeElement("div", { attributes: { "data-row-key": "0" }, children: [
		fakeElement("span", { attributes: { "aria-hidden": "true" } }),
		folded30Row
	] });
	const folded30Card = fakeElement("li", { children: [folded30Entry] });

	/* DSH 0.3.0 and 0.4.0, unfolded: labels with the inputs, the advanced grid inside the
	 * row grid (0.4.0 marks it `data-expanded`), and the same toggle. */
	const expanded30Id = fakeElement("input", { attributes: { type: "text" }, value: "cpa/model-expanded" });
	const expanded30Toggle = fakeElement("button", { attributes: { "aria-expanded": "true", "aria-label": "模型选项 2" } });
	const expanded30Row = fakeElement("div", { attributes: { "data-expanded": "true" }, children: [
		fakeElement("label", { children: [expanded30Id] }),
		fakeElement("label", { children: [fakeElement("input", { attributes: { type: "text" }, value: "" })] }),
		expanded30Toggle,
		fakeElement("button", { attributes: { "aria-label": "删除模型 2" } }),
		fakeElement("div", { children: [fakeElement("label", { children: [fakeElement("input", { attributes: { type: "text", inputMode: "numeric" } })] })] })
	] });
	const expanded30Entry = fakeElement("div", { attributes: { "data-row-key": "1" }, children: [expanded30Row] });
	const expanded30Card = fakeElement("li", { children: [expanded30Entry] });

	/* A folded row whose id has not been typed yet: the summary shows a placeholder marked
	 * with data-unnamed, which must not be read as a model id. */
	const unnamed30Row = fakeElement("div", { children: [
		fakeElement("div", { children: [fakeElement("span", { attributes: { "data-unnamed": "true" }, text: "模型 ID" })] }),
		fakeElement("button", { attributes: { "aria-expanded": "false" } }),
		fakeElement("button")
	] });

	/* A fold section's own aria-expanded toggle sits outside every [data-row-key] entry. */
	const foldSectionToggle = fakeElement("button", { attributes: { "aria-expanded": "true" } });
	const foldSectionCard = fakeElement("li", { children: [
		fakeElement("section", { children: [fakeElement("div", { children: [foldSectionToggle] })] }),
		folded30Entry,
		expanded30Entry
	] });

	expect("rows: 0.2.1's row is still one row, and the id is its first cell", [client.rowToggles(legacyCard).length, client.idInputOf(legacyRow).value, client.readoutOnlyRow(legacyRow)], [1, "probe/legacy", false]);
	expect("rows: a row's own disclosure is the one it carries, not ours", client.rowToggles(legacyCard)[0] === legacyToggle, true);
	expect("rows: 0.2.2's row is found too, with the id inside its label", [client.rowToggles(modernCard).length, client.idInputOf(modernRow).value], [1, "qwenclaw/deepseek-v4-flash-0731"]);
	expect("rows: every card of the editor is searched, not just the first row", client.rowToggles(fakeElement("li", { children: [legacyEntry, modernEntry] })).length, 2);
	expect("rows: a row without a text input is not a model row", client.idInputOf(fakeElement("div", { children: [fakeElement("button")] })), null);
	/* 0.3.0: folded and unfolded rows are both model rows; the fold-section toggle is not,
	 * and an id is read from the summary while folded or from the input while unfolded. */
	expect("rows: 0.3.0/0.4.0's folded row is found and its id comes from the summary", [client.rowToggles(folded30Card).length, client.rowToggles(folded30Card)[0] === folded30Toggle, client.rowIdOf(folded30Row)], [1, true, { id: "cpa/model-folded", input: null }]);
	expect("rows: 0.3.0/0.4.0's unfolded row keeps its id input", [client.rowToggles(expanded30Card).length, client.rowIdOf(expanded30Row).id, client.rowIdOf(expanded30Row).input === expanded30Id], [1, "cpa/model-expanded", true]);
	expect("rows: a 0.3.0/0.4.0 card finds both rows, folded first, and ignores the fold-section toggle", [client.rowToggles(foldSectionCard).length, client.rowToggles(foldSectionCard)[0] === folded30Toggle, client.rowToggles(foldSectionCard)[1] === expanded30Toggle], [2, true, true]);
	expect("rows: an untyped folded row's placeholder is not a model id", client.rowIdOf(unnamed30Row).id, "");
	expect("rows: 0.3.0/0.4.0 draws its own controls too, so both row shapes ask for the readout only", [client.readoutOnlyRow(folded30Row), client.readoutOnlyRow(expanded30Row), client.readoutOnlyRow(legacyRow)], [true, true, false]);
	/* The 0.3.0 entry is a four-column grid: the readout has to span it, or it sits in the
	 * first column only (which is what it did before this build was recognised). */
	expect("rows: the readout spans every column of the entry grid", client.Cell({ row: bareRow, choice: client.initialChoice(bareRow), classes: {}, message: undefined, busy: false, readoutOnly: true, dirty: false, onChoice: () => {}, onCommit: () => {} })?.props?.style?.gridColumn, "1 / -1");
	/* 0.2.2 draws its own 推理等级/输入类型 controls, saved by the editor's own 保存: the
	 * cell must report the verdict and draw nothing that would be a second control for
	 * the same stored field. */
	expect("rows: 0.2.2's row asks for the readout only; 0.2.1's still gets the pickers", [client.readoutOnlyRow(modernRow), client.readoutOnlyRow(legacyRow)], [true, false]);
	const readoutNodes = [];
	walk(client.Cell({ row: bareRow, choice: client.initialChoice(bareRow), classes: {}, message: undefined, busy: false, readoutOnly: true, dirty: false, onChoice: () => {}, onCommit: () => {} }), (node) => readoutNodes.push(node));
	expect("rows: the readout-only cell is still one cell, marked as ours", readoutNodes[0].props[client.CELL_ATTR], "");
	expect("rows: it draws no control that could duplicate upstream's", readoutNodes.some((node) => node.type === "button" || node.type === "select"), false);
	expect("rows: and it still says what the chain matched", readoutNodes.some((node) => node.type === "p" && String(node.children?.[0] ?? "").startsWith("自动匹配：zai")), true);
	const fullNodes = [];
	walk(client.Cell({ row: bareRow, choice: client.initialChoice(bareRow), classes: { control: "page-input" }, message: undefined, busy: false, readoutOnly: false, dirty: false, onChoice: () => {}, onCommit: () => {} }), (node) => fullNodes.push(node));
	expect("rows: the full cell is what 0.2.1 still gets", fullNodes.filter((node) => node.props?.items !== undefined && node.props?.anchor !== undefined).length, 2);
}

/*
 * 4: the host route the panel fetches, driven end to end with a synthetic
 * settings document and snapshot so the assertions do not depend on the live one.
 */
const WORK = sandbox("panel");
process.env.DSH_PI_AI_SETTINGS_FILE = WORK.file("settings.yaml");
process.env.DSH_PI_AI_CATALOG_SNAPSHOT = WORK.file("snapshot.json");
process.env.DSH_PI_AI_CATALOG_REFRESH = "0";
writeFileSync(process.env.DSH_PI_AI_SETTINGS_FILE, [
	"llm-pi-ai:",
	"  providers:",
	"    panel-probe:",
	"      api: openai-responses",
	"      baseURL: http://127.0.0.1:1/v1",
	"      models:",
	"        - id: probe/glm-5.3",
	"          name: probe/glm-5.3",
	"        - id: probe/app-auto",
	"          name: probe/app-auto",
	""
].join("\n"));
writeFileSync(process.env.DSH_PI_AI_CATALOG_SNAPSHOT, JSON.stringify({ fetchedAt: new Date().toISOString(), source: "test", providers: 0, count: 0, models: {} }));

const pluginUrl = pathToFileURL(PLUGIN).href;
const host = await import(pluginUrl);
const routes = [];
const noop = () => {};
const hostCtx = {
	get: () => undefined,
	inject: (names, callback) => {
		if (Array.isArray(names) && names.includes("webServer")) callback({ webServer: { register: (route) => { routes.push(route); return noop; } }, effect: (fn) => fn() });
	},
	logger: { debug: noop, info: noop, warn: noop, error: noop },
	llm: { registerConfigurableProviders: () => ({ replace: noop }), registerModelDiscovery: noop, registerAdapter: () => ({ replace: noop }) }
};
host.apply(hostCtx);
expect("the host registered exactly one panel route", routes.map((route) => `${route.kind} ${route.path}`), ["exact /model-metadata/matrix"]);
if (routes.length === 1) {
	const answer = { end: (body) => { answer.body = body; }, writeHead: (status, headers) => { answer.status = status; answer.headers = headers; } };
	routes[0].handler({ method: "GET" }, answer);
	expect("the route answers 200 JSON", [answer.status, answer.headers?.["content-type"]], [200, "application/json; charset=utf-8"]);
	const payload = JSON.parse(answer.body);
	expect("the payload lists the configured route", payload.routes.map((route) => route.route), ["panel-probe"]);
	expect("the payload lists its models", payload.routes[0].models.map((row) => row.id), ["probe/glm-5.3", "probe/app-auto"]);
	expect("a matched model reports its verdict", payload.routes[0].models[0].matched.route, "zai");
	expect("a matched model reports the levels it offers, max included when the catalog has it", payload.routes[0].models[0].matched.levels, ["low", "high", "max"]);
	expect("an unmatched model reports nothing to report", payload.routes[0].models[1].matched, undefined);
	/* A card asks for its own route only. */
	const one = { end: (body) => { one.body = body; }, writeHead: (status, headers) => { one.status = status; one.headers = headers; } };
	routes[0].handler({ method: "GET", url: "/model-metadata/matrix?provider=panel-probe" }, one);
	expect("a per-route request returns just that route", JSON.parse(one.body).routes.map((route) => route.route), ["panel-probe"]);
	const none = { end: (body) => { none.body = body; }, writeHead: () => {} };
	routes[0].handler({ method: "GET", url: "/model-metadata/matrix?provider=absent" }, none);
	expect("an unknown route returns an empty list, not the other routes' data", JSON.parse(none.body).routes, []);
	/*
	 * A card showing an unsaved row (just added or renamed) sends `draft=<id>` for
	 * the ids the stored configuration cannot answer for. The host inspects them
	 * read-only and appends them to that route only; an id already stored is not
	 * duplicated, and a request without drafts is unaffected.
	 */
	const draft = { end: (body) => { draft.body = body; }, writeHead: (status, headers) => { draft.status = status; draft.headers = headers; } };
	routes[0].handler({ method: "GET", url: "/model-metadata/matrix?provider=panel-probe&draft=probe%2Fglm-5.3&draft=probe%2Fgpt-5.4&draft=probe%2Fgpt-5.4" }, draft);
	const draftPayload = JSON.parse(draft.body);
	expect("a draft id is answered under the requested route, without duplicating a stored id", draftPayload.routes[0].models.map((row) => row.id), ["probe/glm-5.3", "probe/app-auto", "probe/gpt-5.4"]);
	expect("the draft row reports what the catalog knows for its name", [draftPayload.routes[0].models[2].matched?.route, draftPayload.routes[0].models[2].stored, draftPayload.routes[0].models[2].declared], ["openai", { id: "probe/gpt-5.4" }, {}]);
	const absentDraft = { end: (body) => { absentDraft.body = body; }, writeHead: () => {} };
	routes[0].handler({ method: "GET", url: "/model-metadata/matrix?provider=absent&draft=probe%2Fgpt-5.4" }, absentDraft);
	expect("a draft id cannot make an unconfigured route appear", JSON.parse(absentDraft.body).routes, []);
	const protoDraft = { end: (body) => { protoDraft.body = body; }, writeHead: () => {} };
	routes[0].handler({ method: "GET", url: "/model-metadata/matrix?provider=__proto__&draft=probe%2Fgpt-5.4" }, protoDraft);
	expect("a draft id cannot target a prototype key as a route", JSON.parse(protoDraft.body).routes, []);
	const clean = { end: (body) => { clean.body = body; }, writeHead: () => {} };
	routes[0].handler({ method: "GET", url: "/model-metadata/matrix?provider=panel-probe" }, clean);
	expect("a request without drafts still answers only the stored rows (the draft is not cached into it)", JSON.parse(clean.body).routes[0].models.map((row) => row.id), ["probe/glm-5.3", "probe/app-auto"]);
	const refused = { end: () => { refused.ended = true; }, writeHead: (status) => { refused.status = status; } };
	routes[0].handler({ method: "POST" }, refused);
	expect("the route refuses anything but GET/HEAD", refused.status, 405);
}

/*
 * 5: the panel route's own rules, which need a process to themselves: the switch
 * that turns the route off and the Host allowlist are read once, at load.
 *
 * The route is the one place this plugin answers a request from outside its own
 * code, so what it refuses matters as much as what it returns: cross-site and
 * cross-origin requests are refused (a page on another origin must not be able to
 * read which models are configured), a 405 says what it does accept, and a HEAD
 * carries the length of the body it did not send.
 */
const PROBE_SOURCE = `
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const [pluginPath, work] = process.argv.slice(2);
mkdirSync(work, { recursive: true });
process.env.DSH_PI_AI_SETTINGS_FILE = work + "/settings.yaml";
process.env.DSH_PI_AI_CATALOG_SNAPSHOT = work + "/snapshot.json";
process.env.DSH_PI_AI_CATALOG_REFRESH = "0";
writeFileSync(process.env.DSH_PI_AI_SETTINGS_FILE, "llm-pi-ai:\\n  providers:\\n    probe-route:\\n      api: openai-responses\\n      baseURL: http://127.0.0.1:1/v1\\n      models:\\n        - id: probe-route/zephyr-9-pro\\n");
writeFileSync(process.env.DSH_PI_AI_CATALOG_SNAPSHOT, JSON.stringify({ fetchedAt: new Date().toISOString(), source: "probe", providers: 0, count: 0, models: {} }));
const routes = [];
const effects = [];
const plugin = await import(pathToFileURL(pluginPath).href);
plugin.apply({
	get: () => undefined,
	logger: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
	/* The daily rule is scheduled through the context, so the probe can see both that it
	 * was asked for and that it was asked for something disposable. */
	effect: (fn, label) => {
		const dispose = fn();
		effects.push({ label, dispose: typeof dispose });
		return dispose;
	},
	inject: (names, callback) => {
		if (Array.isArray(names) && names.includes("webServer")) callback({ webServer: { register: (route) => { routes.push(route); return () => {}; } }, effect: (fn) => fn() });
	}
});
const answer = (request) => new Promise((resolve) => {
	if (routes.length === 0) {
		resolve(null);
		return;
	}
	const chunks = [];
	const res = {
		writeHead: (status, headers) => { res.status = status; res.headers = headers ?? {}; },
		end: (body) => { if (body !== undefined) chunks.push(String(body)); resolve({ status: res.status, headers: res.headers, body: chunks.join("") }); }
	};
	routes[0].handler(request, res);
});
const host = { host: "app.example" };
const loopback = { host: "127.0.0.1:41127" };
console.log(JSON.stringify({
	registered: routes.length,
	effects,
	dailyMs: plugin.DAILY_CHECK_MS,
	get: await answer({ method: "GET", url: "/model-metadata/matrix?provider=probe-route", headers: host }),
	head: await answer({ method: "HEAD", url: "/model-metadata/matrix", headers: host }),
	post: await answer({ method: "POST", url: "/model-metadata/matrix", headers: host }),
	crossSite: await answer({ method: "GET", url: "/model-metadata/matrix", headers: { ...host, "sec-fetch-site": "cross-site" } }),
	foreignOrigin: await answer({ method: "GET", url: "/model-metadata/matrix", headers: { ...host, origin: "https://elsewhere.example" } }),
	sameOrigin: await answer({ method: "GET", url: "/model-metadata/matrix", headers: { ...host, origin: "http://app.example" } }),
	/* The Desktop shell loads the page at dsh-app://app and forwards Host requests to
	 * the loopback listener; depending on the shell build the Origin survives. */
	desktop: await answer({ method: "GET", url: "/model-metadata/matrix", headers: { ...loopback, origin: "dsh-app://app" } }),
	desktopCrossSite: await answer({ method: "GET", url: "/model-metadata/matrix", headers: { ...loopback, origin: "dsh-app://app", "sec-fetch-site": "cross-site" } }),
	desktopPublicHost: await answer({ method: "GET", url: "/model-metadata/matrix", headers: { ...host, origin: "dsh-app://app" } })
}));
`;

/**
 * Drive the route in a child process, so the load-time switches can be varied.
 * @param env - extra environment for the child.
 * @param tag - a sandbox directory name for this run.
 * @param expectRoute - whether this run is supposed to register the route at all.
 * @returns the child's JSON report.
 */
function routeProbe(env, tag, expectRoute = true) {
	const script = WORK.write(`probe-${tag}.mjs`, PROBE_SOURCE);
	const result = spawnSync(process.execPath, [script, PLUGIN, WORK.file(`work-${tag}`)], { encoding: "utf8", env: { ...process.env, ...env } });
	const line = (result.stdout ?? "").trim().split("\n").pop();
	if (result.status !== 0 || line === undefined) throw new Error(`route probe failed: ${result.stderr || result.stdout}`);
	const report = JSON.parse(line);
	/* The route is registered by apply(), which returns early when the pi-ai adapter
	 * cannot be loaded — so a machine without a DSH install gets zero routes, and the
	 * assertions below would report a null dereference instead of the real reason. */
	if (expectRoute && report.registered === 0) {
		throw new Error("the route probe registered nothing: this suite needs a DSH install to load the pi-ai adapter (set DSH_INSTALL to the directory that holds it)");
	}
	return report;
}

const plain = routeProbe({}, "plain");
expect("the panel route is registered exactly once", plain.registered, 1);
expect("a normal request is answered", [plain.get.status, JSON.parse(plain.get.body).routes.map((route) => route.route)], [200, ["probe-route"]]);
expect("the body is not sniffable as anything else", plain.get.headers["x-content-type-options"], "nosniff");
expect("HEAD is answered from the headers alone: no body, and no length computed for one", [plain.head.status, plain.head.body, "content-length" in plain.head.headers], [200, "", false]);
expect("the daily rule is scheduled as a disposable effect", [plain.effects.map((entry) => entry.label), plain.effects.map((entry) => entry.dispose)], [["dsh-model-metadata: daily refresh check"], ["function"]]);
expect("checked hourly, so a process that stays up cannot sit on stale data for weeks", plain.dailyMs, 3600000);
expect("a write is refused, and the refusal says what is accepted", [plain.post.status, plain.post.headers.allow], [405, "GET, HEAD"]);
expect("a page on another origin cannot read it", plain.crossSite.status, 403);
expect("nor a request that claims the data for another origin", plain.foreignOrigin.status, 403);
expect("the app's own page still can", plain.sameOrigin.status, 200);
expect("the Desktop shell's dsh-app://app origin is same-origin over loopback", plain.desktop.status, 200);
expect("and stays readable when the shell also marks it cross-site", plain.desktopCrossSite.status, 200);
expect("but that origin cannot unlock a public Host", plain.desktopPublicHost.status, 403);
const off = routeProbe({ DSH_PI_AI_CATALOG_PANEL: "off" }, "off", false);
expect("DSH_PI_AI_CATALOG_PANEL=off registers no route at all", off.registered, 0);
/* An unrecognized value is the documented exception that falls to the *permissive* end
 * (`on`), not to `off`: this switch is the one whose typo must not silently remove the
 * controls, and the warning in the log is where it is reported. */
const unknownPanel = routeProbe({ DSH_PI_AI_CATALOG_PANEL: "maybe" }, "panel-unknown");
expect("an unrecognized panel value still registers the route", [unknownPanel.registered, unknownPanel.get.status], [1, 200]);
const hostBound = routeProbe({ DSH_PI_AI_CATALOG_PANEL_HOSTS: " app.example , other.example " }, "hosts");
expect("a configured host is answered", hostBound.get.status, 200);
expect("and one that was not configured is not", routeProbe({ DSH_PI_AI_CATALOG_PANEL_HOSTS: "other.example" }, "hosts-miss").get.status, 403);
const hostBoundDesktop = routeProbe({ DSH_PI_AI_CATALOG_PANEL_HOSTS: "other.example" }, "hosts-desktop");
expect("the Desktop shell still reaches its loopback Host through an allowlist", hostBoundDesktop.desktop.status, 200);
expect("while a public Host still has to be listed", hostBoundDesktop.desktopPublicHost.status, 403);

WORK.clean();

finish();
