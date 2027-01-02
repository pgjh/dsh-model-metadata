#!/usr/bin/env node
/**
 * hot-snapshot.mjs — the "new model without a restart" acceptance test.
 *
 * A running server must notice a rewritten snapshot by itself: the plugin keys
 * its lookup on the file's mtime, so an update made by refresh-snapshot.mjs — or
 * by the background refresh — has to change what the very next resolution sees,
 * inside the same process. This drives that directly:
 *
 *   1. a model nothing describes resolves on the route default
 *   2. adding it to the snapshot gives it metadata, mid-process
 *   3. changing its values is seen immediately
 *   4. only trusted snapshots override capacity, not bundled capabilities
 *   5. an unreadable document keeps resolution working
 *
 * Runs against the real install (never modified) with this checkout's plugin, in
 * its own temp directory, and exits non-zero on any mismatch.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { adapterEntry } from "../dev-paths.mjs";
import { buildMatrix } from "../lib/panel.mjs";
import { cordisContext, recordingLogger, sandbox, suite } from "./harness.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ADAPTER = adapterEntry();
const PLUGIN = process.env.DSH_CATALOG_FALLBACK_PLUGIN ?? join(HERE, "..", "lib/index.mjs");
const WORK = sandbox("hot-snapshot");
const SNAPSHOT = WORK.file("models-dev-snapshot.json");

process.env.DSH_PI_AI_CATALOG_SNAPSHOT = SNAPSHOT;
process.env.DSH_PI_AI_CATALOG_REFRESH = "0"; // the test owns the file
process.env.DSH_PI_AI_SETTINGS_FILE = WORK.file("settings.yaml");

/** One snapshot document around the given per-model values. */
function writeSnapshot(models) {
	writeFileSync(SNAPSHOT, JSON.stringify({ fetchedAt: new Date().toISOString(), source: "test", providers: 1, count: Object.keys(models).length, models }));
}
const entry = (contextWindow, reasoning = true) => ({ provider: "vendor", contextWindow, maxTokens: 4096, reasoning });

const { expect, ok, finish } = suite("hot snapshot");

const providers = { providers: { probe: { displayName: "probe", api: "openai-responses", baseURL: "http://127.0.0.1:1/v1", models: [{ id: "acme/glm-5.3", name: "acme/glm-5.3" }, { id: "acme/brand-new-model", name: "acme/brand-new-model" }] } } };
const gpt = "acme/gpt-5.4";
const pinned = "pinned/gpt-5.4";
providers.providers.probe.models.push({ id: gpt, name: gpt }, { id: pinned, name: pinned, contextWindow: 64000, maxTokens: 8000 });
providers.providers.limited = { ...providers.providers.probe, displayName: "limited", models: [{ id: gpt, name: gpt }] };
writeFileSync(process.env.DSH_PI_AI_SETTINGS_FILE, JSON.stringify({ "llm-pi-ai": providers }));

const { logger: quiet, warnings } = recordingLogger();
const plugin = await import(pathToFileURL(PLUGIN).href);
const { apply, Config } = await import(pathToFileURL(ADAPTER).href);
const { ctx, captured } = cordisContext(quiet);
plugin.apply(ctx);
apply(ctx, typeof Config === "function" ? Config(providers) : providers);
const adapter = captured.adapter;
const infoOf = (id) => adapter.resolveModel("probe", id);
const contextOf = async (id) => (await infoOf(id)).context?.contextWindow;

/*
 * What the route reports on its own, without the plugin: pi-ai's number for a route
 * that declares no capacity. Read from a pristine adapter instead of pinned here — the
 * installed adapter owns that value (0.2.2 moved it to 1M), and the assertion below is
 * "the undescribed model is left on the default", not "the default is 262144".
 */
const pristine = {};
const pristineCtx = {
	...ctx,
	llm: {
		...ctx.llm,
		registerAdapter: (_routes, instance) => {
			pristine.adapter = instance;
			return { replace: () => {} };
		}
	}
};
apply(pristineCtx, typeof Config === "function" ? Config(providers) : providers);
const ROUTE_DEFAULT = (await pristine.adapter.resolveModel("probe", "acme/brand-new-model")).context?.contextWindow;

/* 1. nothing anywhere describes this model yet */
expect("undescribed model starts on the route default", await contextOf("acme/brand-new-model"), ROUTE_DEFAULT);
expect("a bundled-catalog model resolves from the catalog", await contextOf("acme/glm-5.3"), 1000000);

/* 2. the snapshot adds it — no restart */
writeSnapshot({ "brand-new-model": entry(131072) });
expect("a model added to the snapshot gains metadata live", await contextOf("acme/brand-new-model"), 131072);
expect("its reasoning levels arrive with it", (await infoOf("acme/brand-new-model")).reasoning?.efforts.map((effort) => effort.id), ["off", "minimal", "low", "medium", "high"]);

/* 3. changed values are seen immediately */
writeSnapshot({ "brand-new-model": entry(65536, false) });
expect("a changed context window is seen immediately", await contextOf("acme/brand-new-model"), 65536);
expect("a withdrawn reasoning capability is seen immediately", (await infoOf("acme/brand-new-model")).reasoning, undefined);

/* 4. A mirror isn't a capacity authority. */
writeSnapshot({ "glm-5.3": entry(123456), "brand-new-model": entry(65536) });
expect("the shipped catalog still wins for a known name", await contextOf("acme/glm-5.3"), 1000000);

const modelOf = (route, id) => adapter.current().models.getModel(route, id);
const builtin = plugin.inspect(gpt).chosen;
const vendor = { provider: "openai", contextWindow: 1050000, maxInputTokens: 922000, maxTokens: 128000, reasoning: false, input: ["text"] };
writeSnapshot({
	"gpt-5.4": entry(2000000),
	"openai/gpt-5.4": { ...entry(1900000), provider: "mirror" },
	"openai/gpt-5.4#2": vendor,
	"limited/gpt-5.4": { provider: "limited", contextWindow: 32000 }
});
const combined = plugin.inspect(gpt, "probe").chosen;
expect("numbered legacy vendor key overrides a short window, not by maximum", [combined.contextWindow, combined.maxTokens, combined.maxInputTokens], [1050000, 128000, 922000]);
expect("the bundled capability source and levels survive a contradictory snapshot", [combined.route, combined.input, combined.reasoning, combined.levels], ["openai", builtin.input, true, builtin.levels]);
expect("the adapter resolves the merged context, not the input limit", await contextOf(gpt), 1050000);
expect("the wire descriptor keeps vision and reasoning", [modelOf("probe", gpt).input, modelOf("probe", gpt).reasoning], [builtin.input, true]);
expect("channel limits are isolated even for identical model ids", [modelOf("limited", gpt).contextWindow, modelOf("probe", gpt).contextWindow], [32000, 1050000]);
expect("explicit capacities beat the vendor", [modelOf("probe", pinned).contextWindow, modelOf("probe", pinned).maxTokens], [64000, 8000]);
const panel = buildMatrix(providers.providers, plugin.inspect, "limited").routes[0].models[0].matched;
expect("panel resolves the same channel and reports each donor", [panel.contextWindow, panel.fieldRoutes.contextWindow, panel.fieldRoutes.maxTokens], [32000, "models.dev:limited", "models.dev:openai"]);
expect("native route/model pairs keep their own constraints", plugin.inspect("gpt-5.4", "openai").chosen.contextWindow, builtin.contextWindow);
writeSnapshot({ "gpt-5.4": { ...vendor, contextWindow: -1, maxTokens: 4096 } });
expect("each limit falls back independently, including a smaller valid output", [await contextOf(gpt), modelOf("probe", gpt).maxTokens], [builtin.contextWindow, 4096]);
writeSnapshot({ "gpt-5.4-preview": vendor, "gpt-54": vendor, "other": { ...vendor, name: "GPT-5.4" } });
expect("a relaxed vendor match never overrides an exact bundled model", plugin.inspect(gpt).chosen, builtin);
writeSnapshot({ "gpt-5.4": { ...vendor, nonChat: true } });
expect("non-chat rows cannot override a chat model", await contextOf(gpt), builtin.contextWindow);

/* 5. a rewrite of exactly the same size is still noticed: the change key is mtime
 * *and* size, and size alone would not see it. */
writeSnapshot({ "brand-new-model": entry(65536) });
const before = await contextOf("acme/brand-new-model");
/* The same document, one digit apart in one number: identical length, different content. */
writeSnapshot({ "brand-new-model": { provider: "vendor", contextWindow: 75536, maxTokens: 4096, reasoning: true } });
expect("a same-size rewrite is seen, so size alone is not the change key", [before, await contextOf("acme/brand-new-model")], [65536, 75536]);

/* 6. a broken file must not take resolution down with it — and must say so. */
writeFileSync(SNAPSHOT, "{ this is not json");
expect("a corrupt snapshot keeps resolution working", typeof (await contextOf("acme/glm-5.3")), "number");
expect("a corrupt snapshot is reported once, not silently swallowed", [warnings.length, warnings[0]?.includes(SNAPSHOT)], [1, true]);
/* Reading it again (a second resolution) must not repeat the warning. */
await contextOf("acme/brand-new-model");
expect("and not repeated on every resolution", warnings.length, 1);

WORK.clean();
finish();
