window.__ModuleLoader__.load({
	id: "@adoniszeng/dsh-mineru",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let _deepseek_ai_dsh_client_ui_primitives_client = require("@deepseek-ai/dsh-client-ui-primitives/client");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region src/client/settings-context.ts
		const SettingsContext = (0, react.createContext)(null);
		/** Loaded settings, transport and translator for components below SettingsPage. */
		function useSettings() {
			const value = (0, react.useContext)(SettingsContext);
			if (value === null) throw new Error("useSettings must be used inside SettingsPage");
			return value;
		}
		//#endregion
		//#region src/domain/ids.ts
		/** Canonical Provider protocol types; provider enums, parsers and discriminants derive from this list. */
		const PROVIDER_TYPES = [
			"self-hosted-v1",
			"self-hosted-legacy-v2",
			"official-v4"
		];
		const PREFIXED_ID = /^(?:mr|mf|mp|mo)_[A-Za-z0-9][A-Za-z0-9._-]{0,123}$/;
		function assertPrefixedId(value, prefix) {
			if (!value.startsWith(`${prefix}_`) || !PREFIXED_ID.test(value)) throw new TypeError(`invalid ${prefix} identifier`);
			return value;
		}
		const asProviderConfigId = (value) => assertPrefixedId(value, "mp");
		//#endregion
		//#region src/config/model.ts
		/** Parse tiers advertised by the MinerU 4.1+ self-hosted Tasks API. */
		const SELF_HOSTED_TIERS = [
			"flash",
			"basic",
			"standard",
			"advanced"
		];
		/** Documented MinerU language values for the precise and Agent APIs. */
		const MINERU_LANGUAGES = [
			"ch",
			"ch_server",
			"en",
			"japan",
			"korean",
			"chinese_cht",
			"ta",
			"te",
			"ka",
			"el",
			"th",
			"latin",
			"arabic",
			"cyrillic",
			"east_slavic",
			"devanagari"
		];
		function isMinerULanguage(value) {
			return MINERU_LANGUAGES.includes(value);
		}
		const PROVIDER_TRAITS = {
			"self-hosted-v1": {
				requiresCredential: false,
				selectsModel: false,
				includesModelOutput: false,
				chunkPageIndexMode: "source"
			},
			"self-hosted-legacy-v2": {
				requiresCredential: false,
				selectsModel: true,
				includesModelOutput: true,
				chunkPageIndexMode: "subset"
			},
			"official-v4": {
				requiresCredential: true,
				selectsModel: true,
				includesModelOutput: true,
				chunkPageIndexMode: "subset"
			}
		};
		const MAX_CHUNK_PAGES_PER_REQUEST = 1e4;
		const PROVIDER_DEFAULTS = {
			"self-hosted-v1": () => ({
				id: asProviderConfigId("mp_self_hosted_v1"),
				type: "self-hosted-v1",
				baseURL: "http://localhost:8000",
				apiKeyEnv: "MINERU_API_KEY",
				ocrMode: "auto",
				allowInsecureHttp: true
			}),
			"self-hosted-legacy-v2": () => ({
				id: asProviderConfigId("mp_self_hosted"),
				type: "self-hosted-legacy-v2",
				baseURL: "http://localhost:18000",
				apiKeyEnv: "MINERU_API_KEY",
				modelMap: {
					pipeline: "pipeline",
					vlm: "vlm-engine"
				},
				allowInsecureHttp: true
			}),
			"official-v4": () => ({
				id: asProviderConfigId("mp_official"),
				type: "official-v4",
				baseURL: "https://mineru.net/api/v4",
				apiKeyEnv: "MINERU_API_KEY",
				models: ["pipeline", "vlm"],
				configuredVersion: "v4"
			})
		};
		function defaultProviderConfig(type) {
			return PROVIDER_DEFAULTS[type]();
		}
		const DEFAULT_PARSE_DEFAULTS = {
			model: "vlm",
			ocr: false,
			parseMethod: "auto",
			language: "ch",
			formula: true,
			table: true
		};
		const DEFAULT_POLLING_CONFIG = {
			pollIntervalMs: 2e3,
			pollTimeoutMs: 6e5,
			requestTimeoutMs: 6e4,
			operationTimeoutMs: 36e5
		};
		const DEFAULT_RETRY_CONFIG = {
			maxAttempts: 3,
			baseDelayMs: 500,
			maxDelayMs: 1e4
		};
		const DEFAULT_OUTPUT_CONFIG = {
			maxInlineChars: 12e3,
			maxInlineImages: 6
		};
		const DEFAULT_CHUNKING_CONFIG = {
			enabled: true,
			maxPagesPerRequest: 200,
			cacheChunks: false
		};
		const DEFAULT_STORAGE_OPTIONS = {
			cacheEnabled: true,
			retainSources: false,
			stagingTtlMs: 864e5
		};
		//#endregion
		//#region src/contracts/rpc.ts
		const RPC_CHANNEL = "/dsh-mineru-api";
		//#endregion
		//#region src/client/helpers.ts
		/** Display order of the provider picker: hosted first, then newest self-hosted protocol. */
		const PROVIDER_ORDER = [
			"official-v4",
			"self-hosted-v1",
			"self-hosted-legacy-v2"
		];
		const PROVIDER_LABEL = {
			"official-v4": "provider.official",
			"self-hosted-v1": "provider.v1",
			"self-hosted-legacy-v2": "provider.legacy"
		};
		function providerTypeLabelKey(type) {
			return PROVIDER_LABEL[type];
		}
		function orderedProviders(config) {
			return config.providers.toSorted((a, b) => PROVIDER_ORDER.indexOf(a.type) - PROVIDER_ORDER.indexOf(b.type));
		}
		function activeProviderOf(config) {
			return config.providers.find((provider) => provider.id === config.activeProvider);
		}
		/** Structural equality for JSON-shaped values; an own key holding undefined equals an absent key. */
		function structurallyEqual(a, b) {
			if (Object.is(a, b)) return true;
			if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
			if (Array.isArray(a) !== Array.isArray(b)) return false;
			if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, index) => structurallyEqual(item, b[index]));
			const left = a;
			const right = b;
			const keys = /* @__PURE__ */ new Set([...Object.keys(left), ...Object.keys(right)]);
			for (const key of keys) if (!structurallyEqual(left[key], right[key])) return false;
			return true;
		}
		/** Add a default profile for every protocol the stored config lacks, keeping existing profiles untouched. */
		function ensureProviderProfiles(config) {
			const providers = [...config.providers];
			for (const type of PROVIDER_TYPES) {
				if (providers.some((provider) => provider.type === type)) continue;
				const defaults = defaultProviderConfig(type);
				let id = defaults.id;
				for (let suffix = 2; providers.some((provider) => provider.id === id); suffix++) id = asProviderConfigId(defaults.id + "_" + String(suffix));
				providers.push({
					...defaults,
					id
				});
			}
			return providers.length === config.providers.length ? config : {
				...config,
				providers
			};
		}
		function patchActiveProvider(config, patch) {
			return {
				...config,
				providers: config.providers.map((provider) => provider.id === config.activeProvider ? {
					...provider,
					...patch
				} : provider)
			};
		}
		/** Official v4 cannot express txt and only accepts its enabled models; other protocols keep shared defaults. */
		function normalizeProviderDefaults(config, provider) {
			if (provider.type !== "official-v4") return config;
			const model = provider.models.includes(config.defaults.model) ? config.defaults.model : provider.models[0];
			if (model === void 0) return config;
			const parseMethod = config.defaults.parseMethod === "txt" ? "auto" : config.defaults.parseMethod;
			const language = isMinerULanguage(config.defaults.language) ? config.defaults.language : DEFAULT_PARSE_DEFAULTS.language;
			if (model === config.defaults.model && parseMethod === config.defaults.parseMethod && language === config.defaults.language) return config;
			return {
				...config,
				defaults: {
					...config.defaults,
					model,
					parseMethod,
					ocr: parseMethod === "ocr",
					language
				}
			};
		}
		function activateProvider(config, providerId) {
			const provider = config.providers.find((candidate) => candidate.id === providerId);
			if (provider === void 0 || provider.id === config.activeProvider) return config;
			return normalizeProviderDefaults({
				...config,
				activeProvider: provider.id
			}, provider);
		}
		const PROVIDER_MODELS = ["pipeline", "vlm"];
		/** Toggle one official cloud model; at least one stays enabled and shared defaults follow the change. */
		function toggleOfficialModel(config, model) {
			const provider = activeProviderOf(config);
			if (provider?.type !== "official-v4") return config;
			const models = provider.models.includes(model) ? provider.models.filter((candidate) => candidate !== model) : PROVIDER_MODELS.filter((candidate) => candidate === model || provider.models.includes(candidate));
			if (models.length === 0) return config;
			return normalizeProviderDefaults(patchActiveProvider(config, { models }), {
				...provider,
				models
			});
		}
		function updateConfigSection(config, section, patch) {
			return {
				...config,
				[section]: {
					...config[section],
					...patch
				}
			};
		}
		/** Restore one editable section; storageRoot, limits and profile identities are never reset here. */
		function resetConfigSection(config, section) {
			switch (section) {
				case "defaults": {
					const active = activeProviderOf(config);
					if (active?.type === "self-hosted-v1") return patchActiveProvider(config, { ocrMode: "auto" });
					const next = {
						...config,
						defaults: { ...DEFAULT_PARSE_DEFAULTS }
					};
					return active === void 0 ? next : normalizeProviderDefaults(next, active);
				}
				case "polling": return {
					...config,
					polling: { ...DEFAULT_POLLING_CONFIG }
				};
				case "retry": return {
					...config,
					retry: { ...DEFAULT_RETRY_CONFIG }
				};
				case "output": return {
					...config,
					output: { ...DEFAULT_OUTPUT_CONFIG }
				};
				case "chunking": return {
					...config,
					chunking: { ...DEFAULT_CHUNKING_CONFIG }
				};
				case "storage": return {
					...config,
					storage: {
						...config.storage,
						cacheEnabled: DEFAULT_STORAGE_OPTIONS.cacheEnabled,
						stagingTtlMs: DEFAULT_STORAGE_OPTIONS.stagingTtlMs,
						retainSources: DEFAULT_STORAGE_OPTIONS.retainSources
					}
				};
				case "providers": {
					const providers = config.providers.map((p) => ({
						...defaultProviderConfig(p.type),
						id: p.id
					}));
					const next = {
						...config,
						providers
					};
					const active = activeProviderOf(next);
					return active === void 0 ? next : normalizeProviderDefaults(next, active);
				}
			}
		}
		const ADVANCED_SECTIONS = [
			"polling",
			"retry",
			"output"
		];
		/** The Advanced section's restore action: polling, retry and output budgets only. */
		function resetAdvancedSettings(config) {
			return ADVANCED_SECTIONS.reduce((next, section) => resetConfigSection(next, section), config);
		}
		function hasAdvancedDefaults(config) {
			return structurallyEqual(resetAdvancedSettings(config), config);
		}
		var RpcError = class extends Error {
			code;
			constructor(message, code) {
				super(message);
				this.code = code;
				this.name = "RpcError";
			}
		};
		async function callRpc(rpc, endpoint, payload) {
			const result = await rpc.call(RPC_CHANNEL, endpoint, payload);
			if (!result.ok) throw new RpcError(result.error.message, result.error.code);
			return result.value;
		}
		function errorMessage(error) {
			return error instanceof Error ? error.message : String(error);
		}
		function credentialReference(provider) {
			const reference = provider?.apiKeyEnv?.trim();
			return reference === void 0 || reference.length === 0 ? void 0 : reference;
		}
		async function describeCredential(credentials, reference) {
			const result = await credentials.describe([reference]);
			if (!result.ok) throw new Error(result.error.message);
			return result.value[reference] ?? {
				configured: false,
				writable: true
			};
		}
		async function storeCredential(credentials, reference, value) {
			const secret = value.trim();
			if (secret.length === 0) throw new TypeError("API key must not be empty");
			const result = await credentials.set(reference, secret);
			if (!result.ok) throw new Error(result.error.message);
		}
		async function clearCredential(credentials, reference) {
			const result = await credentials.unset(reference);
			if (!result.ok) throw new Error(result.error.message);
		}
		const BYTE_UNITS = [
			"B",
			"KiB",
			"MiB",
			"GiB",
			"TiB"
		];
		/** Human byte size; `lowerBound` marks totals from an incomplete scan. */
		function formatBytes(bytes, lowerBound = false) {
			let value = bytes;
			let unit = 0;
			while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
				value /= 1024;
				unit++;
			}
			const precision = unit === 0 || value >= 100 ? 0 : value >= 10 ? 1 : 2;
			return (lowerBound ? "≥ " : "") + value.toFixed(precision) + " " + BYTE_UNITS[unit];
		}
		const IDLE = { kind: "idle" };
		function initialSettingsState(response) {
			const config = ensureProviderProfiles(response.config);
			return {
				saved: config,
				draft: config,
				revision: response.revision,
				keyDrafts: {},
				adjustments: [],
				status: IDLE
			};
		}
		/** Edits retire a transient "saved" notice but keep errors and conflicts visible until resolved. */
		function afterEdit(status) {
			return status.kind === "saved" ? IDLE : status;
		}
		function classifySaveError(error) {
			return (typeof error === "object" && error !== null ? error.code : void 0) === "mineru/conflict" ? { kind: "conflict" } : {
				kind: "error",
				message: errorMessage(error)
			};
		}
		function adjustmentsFor(before, after) {
			return [
				"model",
				"parseMethod",
				"language"
			].filter((field) => before.defaults[field] !== after.defaults[field]).map((field) => ({
				providerId: after.activeProvider,
				field,
				value: after.defaults[field]
			}));
		}
		function settingsReducer(state, action) {
			if (action.type === "loaded") return initialSettingsState(action.response);
			if (state === null) return state;
			switch (action.type) {
				case "edit": {
					const draft = action.update(state.draft);
					return draft === state.draft ? state : {
						...state,
						draft,
						status: afterEdit(state.status)
					};
				}
				case "activate": {
					const draft = activateProvider(state.draft, action.providerId);
					if (draft === state.draft) return state;
					return {
						...state,
						draft,
						adjustments: adjustmentsFor(state.draft, draft),
						status: afterEdit(state.status)
					};
				}
				case "keyDraft": return {
					...state,
					keyDrafts: {
						...state.keyDrafts,
						[action.reference]: action.value
					},
					status: afterEdit(state.status)
				};
				case "discard": return {
					...state,
					draft: state.saved,
					keyDrafts: {},
					adjustments: [],
					status: IDLE
				};
				case "saveStarted": return {
					...state,
					status: { kind: "saving" }
				};
				case "configSaved": {
					const saved = ensureProviderProfiles(action.response.config);
					const draft = structurallyEqual(state.draft, action.submitted) ? saved : state.draft;
					return {
						...state,
						saved,
						draft,
						revision: action.response.revision,
						adjustments: []
					};
				}
				case "keysStored": {
					const keyDrafts = Object.fromEntries(Object.entries(state.keyDrafts).filter(([reference, value]) => !action.keys.some((key) => key.reference === reference && key.value === value.trim())));
					return {
						...state,
						keyDrafts,
						status: { kind: "saved" }
					};
				}
				case "saveFailed": return {
					...state,
					status: classifySaveError(action.error)
				};
				case "savedNoticeExpired": return state.status.kind === "saved" ? {
					...state,
					status: IDLE
				} : state;
			}
		}
		function pendingKeys(state) {
			return Object.entries(state.keyDrafts).map(([reference, value]) => ({
				reference,
				value: value.trim()
			})).filter((entry) => entry.value.length > 0);
		}
		function isDirty(state) {
			return !structurallyEqual(state.draft, state.saved) || pendingKeys(state).length > 0;
		}
		/** The config.set request: the complete draft, bound to the revision it was edited from. */
		function savePayload(state) {
			return state.revision === null ? { config: state.draft } : {
				config: state.draft,
				expected_revision: state.revision
			};
		}
		function actionBarMode(state) {
			switch (state.status.kind) {
				case "saving": return "saving";
				case "conflict": return "conflict";
				case "error": return "error";
				case "saved": return isDirty(state) ? "dirty" : "saved";
				case "idle": return isDirty(state) ? "dirty" : "hidden";
			}
		}
		/** Switch notices for the active provider whose adjusted value is still in the draft. */
		function visibleAdjustments(state) {
			return state.adjustments.filter((adjustment) => adjustment.providerId === state.draft.activeProvider && state.draft.defaults[adjustment.field] === adjustment.value).map((adjustment) => adjustment.field);
		}
		//#endregion
		//#region src/client/units.ts
		const positive = () => [1, Number.MAX_SAFE_INTEGER];
		const field = (spec) => spec;
		const NUMBER_FIELDS = {
			pollInterval: field({
				id: "mineru-poll-interval",
				section: "polling",
				key: "pollIntervalMs",
				label: "field.pollInterval",
				unit: "unit.seconds",
				scale: 1e3,
				bounds: positive
			}),
			requestTimeout: field({
				id: "mineru-request-timeout",
				section: "polling",
				key: "requestTimeoutMs",
				label: "field.requestTimeout",
				unit: "unit.seconds",
				scale: 1e3,
				bounds: positive
			}),
			retryAttempts: field({
				id: "mineru-retry-attempts",
				section: "retry",
				key: "maxAttempts",
				label: "field.retryAttempts",
				unit: "unit.times",
				scale: 1,
				bounds: () => [1, 10]
			}),
			retryDelay: field({
				id: "mineru-retry-delay",
				section: "retry",
				key: "baseDelayMs",
				label: "field.retryDelay",
				unit: "unit.ms",
				scale: 1,
				bounds: (config) => [1, Math.min(6e4, config.retry.maxDelayMs)]
			}),
			maxChars: field({
				id: "mineru-max-chars",
				section: "output",
				key: "maxInlineChars",
				label: "field.maxChars",
				unit: "unit.chars",
				scale: 1,
				bounds: () => [1024, 1e6]
			}),
			maxImages: field({
				id: "mineru-max-images",
				section: "output",
				key: "maxInlineImages",
				label: "field.maxImages",
				unit: "unit.images",
				scale: 1,
				bounds: () => [0, 100]
			}),
			stagingTtl: field({
				id: "mineru-staging-ttl",
				section: "storage",
				key: "stagingTtlMs",
				label: "field.stagingTtl",
				hint: "field.stagingTtl.hint",
				unit: "unit.hours",
				scale: 36e5,
				bounds: positive
			}),
			maxPagesPerRequest: field({
				id: "mineru-max-pages-per-request",
				section: "chunking",
				key: "maxPagesPerRequest",
				label: "field.maxPagesPerRequest",
				hint: "field.maxPagesPerRequest.hint",
				unit: "unit.pages",
				scale: 1,
				bounds: () => [1, MAX_CHUNK_PAGES_PER_REQUEST]
			})
		};
		function readNumber(config, spec) {
			return config[spec.section][spec.key];
		}
		/** Display text for a base-unit value; parseNumber(formatNumber(v)) returns v exactly for safe integers. */
		function formatNumber(base, scale) {
			return String(base / scale);
		}
		/** Base-unit integer for display text, or undefined when it is not a whole base unit inside the bounds. */
		function parseNumber(text, scale, [min, max]) {
			const trimmed = text.trim();
			if (trimmed === "") return void 0;
			const display = Number(trimmed);
			if (!Number.isFinite(display)) return void 0;
			const exact = display * scale;
			const base = Math.round(exact);
			if (Math.abs(exact - base) > 1e-6 * Math.max(1, Math.abs(base))) return void 0;
			return Number.isSafeInteger(base) && base >= min && base <= max ? base : void 0;
		}
		function writeNumber(config, spec, base) {
			return updateConfigSection(config, spec.section, { [spec.key]: base });
		}
		//#endregion
		//#region \0dsh-css:src/client/components/Field.module.css.mjs
		var Field_module_css_default = {
			"card": "dshm_Lv_I3G_card",
			"chevron": "dshm_Lv_I3G_chevron",
			"compact": "dshm_Lv_I3G_compact",
			"control": "dshm_Lv_I3G_control",
			"disclosure": "dshm_Lv_I3G_disclosure",
			"error": "dshm_Lv_I3G_error",
			"footer": "dshm_Lv_I3G_footer",
			"group": "dshm_Lv_I3G_group",
			"hint": "dshm_Lv_I3G_hint",
			"input": "dshm_Lv_I3G_input",
			"label": "dshm_Lv_I3G_label",
			"note": "dshm_Lv_I3G_note",
			"number": "dshm_Lv_I3G_number",
			"numberInput": "dshm_Lv_I3G_numberInput",
			"row": "dshm_Lv_I3G_row",
			"section": "dshm_Lv_I3G_section",
			"sectionHead": "dshm_Lv_I3G_sectionHead",
			"sectionHint": "dshm_Lv_I3G_sectionHint",
			"sectionTitle": "dshm_Lv_I3G_sectionTitle",
			"sectionToggle": "dshm_Lv_I3G_sectionToggle",
			"select": "dshm_Lv_I3G_select",
			"selectIcon": "dshm_Lv_I3G_selectIcon",
			"selectWrap": "dshm_Lv_I3G_selectWrap",
			"stacked": "dshm_Lv_I3G_stacked",
			"text": "dshm_Lv_I3G_text",
			"unit": "dshm_Lv_I3G_unit"
		};
		//#endregion
		//#region src/client/components/Field.tsx
		function cx(...names) {
			return names.filter(Boolean).join(" ");
		}
		/** aria-describedby for a control whose hint and error use the `<id>-hint` / `<id>-error` convention. */
		function describedBy(id, hint, error) {
			return [hint ? id + "-hint" : "", error ? id + "-error" : ""].filter(Boolean).join(" ") || void 0;
		}
		/**
		* A titled settings card. With `collapsible`, the title is the disclosure toggle and the
		* card renders only while open; drafts live in the controller, so collapsing loses nothing.
		*/
		function Section({ name, title, hint, collapsible, children }) {
			const id = (0, react.useId)();
			const cardId = id + "-card";
			const open = collapsible?.open ?? true;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: Field_module_css_default.section,
				"aria-labelledby": id,
				"data-section": name,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: Field_module_css_default.sectionHead,
					children: [collapsible === void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", {
						id,
						className: Field_module_css_default.sectionTitle,
						children: title
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", {
						className: Field_module_css_default.sectionTitle,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							id,
							type: "button",
							className: Field_module_css_default.sectionToggle,
							"aria-expanded": open,
							"aria-controls": cardId,
							onClick: collapsible.onToggle,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.IconChevronDownOutlineRegular, { className: Field_module_css_default.chevron }), title]
						})
					}), hint === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: Field_module_css_default.sectionHint,
						children: hint
					})]
				}), open ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					id: cardId,
					className: Field_module_css_default.card,
					children
				}) : null]
			});
		}
		/** Trailing card action with its explanation, e.g. restoring a section's defaults. */
		function CardFooter({ id, hint, children }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: Field_module_css_default.footer,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: Field_module_css_default.hint,
					id,
					children: hint
				}), children]
			});
		}
		/** Rows nested inside a card child keep the card's hairline rhythm. */
		function RowGroup({ id, children }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				id,
				className: Field_module_css_default.group,
				children
			});
		}
		/** One hairline-separated settings row: label and hint, then the control. */
		function Row({ id, label, hint, error, stacked, compact, labelsControl = true, children }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: cx(Field_module_css_default.row, stacked && Field_module_css_default.stacked, compact && Field_module_css_default.compact),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Field_module_css_default.text,
						children: [labelsControl ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
							className: Field_module_css_default.label,
							htmlFor: id,
							children: label
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: Field_module_css_default.label,
							id: id + "-label",
							children: label
						}), hint ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: Field_module_css_default.hint,
							id: id + "-hint",
							children: hint
						}) : null]
					}),
					children === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Field_module_css_default.control,
						children
					}),
					error ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: Field_module_css_default.error,
						id: id + "-error",
						role: "alert",
						children: error
					}) : null
				]
			});
		}
		function TextField({ id, label, hint, value, onChange, placeholder, type = "text", disabled, children }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Row, {
				id,
				label,
				hint,
				stacked: true,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Input, {
					id,
					className: Field_module_css_default.input,
					type,
					value,
					placeholder,
					disabled,
					spellCheck: false,
					autoComplete: type === "password" ? "off" : void 0,
					"aria-describedby": describedBy(id, hint, false),
					onChange: (event) => {
						onChange(event.target.value);
					}
				}), children]
			});
		}
		function SelectField({ id, label, hint, note, value, options, onChange }) {
			const noteId = id + "-note";
			const describe = [describedBy(id, hint, false), note ? noteId : void 0].filter(Boolean).join(" ") || void 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Row, {
				id,
				label,
				hint,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					className: Field_module_css_default.selectWrap,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
						id,
						className: Field_module_css_default.select,
						value,
						"aria-describedby": describe,
						onChange: (event) => {
							onChange(event.target.value);
						},
						children: options.map((option) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
							value: option.value,
							children: option.label
						}, option.value))
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.IconChevronDownOutlineRegular, { className: Field_module_css_default.selectIcon })]
				}), note ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: Field_module_css_default.note,
					id: noteId,
					role: "status",
					children: note
				}) : null]
			});
		}
		function SwitchRow({ id, label, hint, checked, onChange, disabled }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
				id,
				label,
				hint,
				compact: true,
				labelsControl: false,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Switch, {
					checked,
					onChange,
					label,
					disabled
				})
			});
		}
		/**
		* A base-unit integer edited in display units. While focused the typed text is kept as-is;
		* every valid value commits to the draft immediately, and blur restores the committed value.
		*/
		function NumberField({ spec }) {
			const { settings, t } = useSettings();
			const [editing, setEditing] = (0, react.useState)();
			const config = settings.state.draft;
			const bounds = spec.bounds(config);
			const value = readNumber(config, spec);
			const text = editing ?? formatNumber(value, spec.scale);
			const invalid = editing !== void 0 && parseNumber(editing, spec.scale, bounds) === void 0;
			const error = invalid ? t("field.range", {
				min: formatNumber(bounds[0], spec.scale),
				max: formatNumber(bounds[1], spec.scale)
			}) : void 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
				id: spec.id,
				label: t(spec.label),
				hint: spec.hint === void 0 ? void 0 : t(spec.hint),
				error,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					className: Field_module_css_default.number,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Input, {
						id: spec.id,
						className: Field_module_css_default.numberInput,
						inputMode: "decimal",
						value: text,
						"aria-invalid": invalid || void 0,
						"aria-describedby": describedBy(spec.id, spec.hint, error),
						onChange: (event) => {
							const next = event.target.value;
							setEditing(next);
							const base = parseNumber(next, spec.scale, bounds);
							if (base !== void 0 && base !== value) settings.edit((current) => writeNumber(current, spec, base));
						},
						onBlur: () => {
							setEditing(void 0);
						}
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: Field_module_css_default.unit,
						children: t(spec.unit)
					})]
				})
			});
		}
		/** Inline disclosure toggle in the host's details style; content stays caller-owned. */
		function DisclosureButton({ id, open, onToggle, children }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
				type: "button",
				className: Field_module_css_default.disclosure,
				"aria-expanded": open,
				"aria-controls": id,
				onClick: onToggle,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.IconChevronDownOutlineRegular, { className: Field_module_css_default.chevron }), children]
			});
		}
		//#endregion
		//#region \0dsh-css:src/client/components/ActionBar.module.css.mjs
		var ActionBar_module_css_default = {
			"bar": "dshm_C6XeSq_bar",
			"dock": "dshm_C6XeSq_dock",
			"problem": "dshm_C6XeSq_problem",
			"rise": "dshm_C6XeSq_rise",
			"saved": "dshm_C6XeSq_saved",
			"status": "dshm_C6XeSq_status"
		};
		//#endregion
		//#region src/client/components/ActionBar.tsx
		/**
		* Floating save bar, present only when there is something to act on: a dirty draft,
		* a save in flight, a failure, a revision conflict, or a brief "Saved" confirmation.
		*/
		function ActionBar() {
			const { settings, t } = useSettings();
			const { state } = settings;
			const mode = actionBarMode(state);
			if (mode === "hidden") return null;
			if (mode === "saved") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: ActionBar_module_css_default.dock,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
					className: cx(ActionBar_module_css_default.bar, ActionBar_module_css_default.saved),
					role: "status",
					"data-action-bar": "saved",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.IconCheckOutlineRegular, { size: 14 }), t("bar.saved")]
				})
			});
			const message = state.status.kind === "error" ? t("bar.failed", { message: state.status.message }) : mode === "conflict" ? t("bar.conflict") : mode === "saving" ? t("bar.saving") : t("bar.unsaved");
			const tone = mode === "error" || mode === "conflict" ? ActionBar_module_css_default.problem : void 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: ActionBar_module_css_default.dock,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: ActionBar_module_css_default.bar,
					"data-action-bar": mode,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: cx(ActionBar_module_css_default.status, tone),
						role: tone === void 0 ? "status" : "alert",
						title: message,
						children: message
					}), mode === "conflict" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						variant: "primary",
						size: "sm",
						onClick: () => {
							settings.reload();
						},
						children: t("action.reload")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						variant: "ghost",
						size: "sm",
						disabled: mode === "saving",
						onClick: settings.discard,
						children: t("action.discard")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						variant: "primary",
						size: "sm",
						disabled: settings.mutation !== void 0,
						onClick: () => {
							settings.save();
						},
						children: t("action.save")
					})] })]
				})
			});
		}
		//#endregion
		//#region src/client/components/AdvancedSection.tsx
		const ADVANCED_FIELDS = [
			NUMBER_FIELDS.pollInterval,
			NUMBER_FIELDS.requestTimeout,
			NUMBER_FIELDS.retryAttempts,
			NUMBER_FIELDS.retryDelay,
			NUMBER_FIELDS.maxChars,
			NUMBER_FIELDS.maxImages
		];
		function AdvancedSection() {
			const { settings, t } = useSettings();
			const [open, setOpen] = (0, react.useState)(false);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Section, {
				name: "advanced",
				title: t("section.advanced"),
				collapsible: {
					open,
					onToggle: () => {
						setOpen((value) => !value);
					}
				},
				children: [ADVANCED_FIELDS.map((spec) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NumberField, { spec }, spec.id)), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CardFooter, {
					id: "mineru-restore-defaults-hint",
					hint: t("restoreDefaults.hint"),
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						variant: "outline",
						size: "sm",
						"aria-describedby": "mineru-restore-defaults-hint",
						disabled: hasAdvancedDefaults(settings.state.draft),
						onClick: () => {
							settings.edit(resetAdvancedSettings);
						},
						children: t("action.restoreDefaults")
					})
				})]
			});
		}
		//#endregion
		//#region src/client/components/ChunkingSection.tsx
		function ChunkingSection() {
			const { settings, t } = useSettings();
			const { chunking } = settings.state.draft;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Section, {
				name: "chunking",
				title: t("section.chunking"),
				hint: t("section.chunking.hint"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SwitchRow, {
						id: "mineru-chunking-enabled",
						label: t("field.chunkingEnabled"),
						hint: t("field.chunkingEnabled.hint"),
						checked: chunking.enabled,
						onChange: (enabled) => {
							settings.edit((config) => updateConfigSection(config, "chunking", { enabled }));
						}
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SwitchRow, {
						id: "mineru-chunking-cache-chunks",
						label: t("field.chunkingCacheChunks"),
						hint: t("field.chunkingCacheChunks.hint"),
						checked: chunking.cacheChunks,
						onChange: (cacheChunks) => {
							settings.edit((config) => updateConfigSection(config, "chunking", { cacheChunks }));
						}
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(NumberField, { spec: NUMBER_FIELDS.maxPagesPerRequest })
				]
			});
		}
		//#endregion
		//#region src/client/components/ParsingSection.tsx
		const METHOD_LABEL = {
			auto: "parse.auto",
			txt: "parse.txt",
			ocr: "parse.ocr"
		};
		const TIER_LABEL = {
			flash: "tier.flash",
			basic: "tier.basic",
			standard: "tier.standard",
			advanced: "tier.advanced"
		};
		const MODEL_LABEL = {
			pipeline: "model.pipeline",
			vlm: "model.vlm"
		};
		const LANGUAGE_LABEL = {
			ch: "language.ch",
			ch_server: "language.ch_server",
			en: "language.en",
			japan: "language.japan",
			korean: "language.korean",
			chinese_cht: "language.chinese_cht",
			ta: "language.ta",
			te: "language.te",
			ka: "language.ka",
			el: "language.el",
			th: "language.th",
			latin: "language.latin",
			arabic: "language.arabic",
			cyrillic: "language.cyrillic",
			east_slavic: "language.east_slavic",
			devanagari: "language.devanagari"
		};
		function ParsingSection() {
			const { settings, t } = useSettings();
			const { provider, state } = settings;
			const { defaults } = state.draft;
			if (provider.type === "self-hosted-v1") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Section, {
				name: "parsing",
				title: t("section.parsing"),
				hint: t("section.parsing.v1"),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectField, {
					id: "mineru-tier",
					label: t("field.tier"),
					hint: t("field.tier.hint"),
					value: provider.tier ?? "",
					options: [{
						value: "",
						label: t("tier.default")
					}, ...SELF_HOSTED_TIERS.map((tier) => ({
						value: tier,
						label: t(TIER_LABEL[tier])
					}))],
					onChange: (tier) => {
						settings.edit((config) => patchActiveProvider(config, { tier: tier === "" ? void 0 : tier }));
					}
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectField, {
					id: "mineru-ocr-mode",
					label: t("field.parseMethod"),
					value: provider.ocrMode,
					options: [
						"auto",
						"txt",
						"ocr"
					].map((method) => ({
						value: method,
						label: t(METHOD_LABEL[method])
					})),
					onChange: (ocrMode) => {
						settings.edit((config) => patchActiveProvider(config, { ocrMode }));
					}
				})]
			});
			const official = provider.type === "official-v4";
			const adjusted = visibleAdjustments(state);
			const models = official ? provider.models : PROVIDER_MODELS;
			const methods = official ? ["auto", "ocr"] : [
				"auto",
				"txt",
				"ocr"
			];
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Section, {
				name: "parsing",
				title: t("section.parsing"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectField, {
						id: "mineru-model",
						label: t("field.model"),
						hint: t("field.model.hint"),
						note: adjusted.includes("model") ? t("adjusted.model") : void 0,
						value: defaults.model,
						options: models.map((model) => ({
							value: model,
							label: t(MODEL_LABEL[model])
						})),
						onChange: (model) => {
							settings.edit((config) => updateConfigSection(config, "defaults", { model }));
						}
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectField, {
						id: "mineru-parse-method",
						label: t("field.parseMethod"),
						hint: t("field.parseMethod.hint"),
						note: adjusted.includes("parseMethod") ? t("adjusted.parseMethod") : void 0,
						value: defaults.parseMethod,
						options: methods.map((method) => ({
							value: method,
							label: t(METHOD_LABEL[method])
						})),
						onChange: (parseMethod) => {
							settings.edit((config) => updateConfigSection(config, "defaults", {
								parseMethod,
								ocr: parseMethod === "ocr"
							}));
						}
					}),
					official ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectField, {
						id: "mineru-language",
						label: t("field.language"),
						hint: t("field.language.hint"),
						note: adjusted.includes("language") ? t("adjusted.language") : void 0,
						value: defaults.language,
						options: MINERU_LANGUAGES.map((language) => ({
							value: language,
							label: t(LANGUAGE_LABEL[language])
						})),
						onChange: (language) => {
							settings.edit((config) => updateConfigSection(config, "defaults", { language }));
						}
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SwitchRow, {
						id: "mineru-formula",
						label: t("field.formula"),
						hint: t("field.formula.hint"),
						checked: defaults.formula,
						onChange: (formula) => {
							settings.edit((config) => updateConfigSection(config, "defaults", { formula }));
						}
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SwitchRow, {
						id: "mineru-table",
						label: t("field.table"),
						hint: t("field.table.hint"),
						checked: defaults.table,
						onChange: (table) => {
							settings.edit((config) => updateConfigSection(config, "defaults", { table }));
						}
					})
				]
			});
		}
		//#endregion
		//#region src/client/components/ApiKeyField.tsx
		function credentialTag(state, t) {
			switch (state.kind) {
				case "loading": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Tag, {
					tone: "quiet",
					children: t("apiKey.checking")
				});
				case "ready":
					if (!state.view.writable) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Tag, {
						tone: "outline",
						children: t("apiKey.envOnly")
					});
					return state.view.configured ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Tag, {
						tone: "success",
						children: t("apiKey.stored")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Tag, {
						tone: "neutral",
						children: t("apiKey.missing")
					});
				case "none":
				case "failed": return null;
			}
		}
		/** Secret input: typed keys stay out of the config draft and are stored on Save. */
		function ApiKeyField() {
			const { settings, t } = useSettings();
			const { reference, state, error, remove } = settings.credential;
			const view = state.kind === "ready" ? state.view : void 0;
			const writable = view?.writable ?? true;
			const required = PROVIDER_TRAITS[settings.provider.type].requiresCredential;
			const hint = reference === void 0 ? t("apiKey.noReference") : error ?? (state.kind === "failed" ? state.message : !writable ? t("apiKey.readOnly") : t(required ? "apiKey.hintRequired" : "apiKey.hintOptional"));
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(TextField, {
				id: "mineru-api-key",
				type: "password",
				label: t("field.apiKey"),
				hint,
				value: reference === void 0 ? "" : settings.state.keyDrafts[reference] ?? "",
				placeholder: t(view?.configured ? "apiKey.placeholderStored" : "apiKey.placeholderEmpty"),
				disabled: reference === void 0 || !writable || settings.mutation === "remove",
				onChange: (value) => {
					if (reference !== void 0) settings.setKeyDraft(reference, value);
				},
				children: [credentialTag(state, t), view?.configured && view.writable ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "ghost",
					size: "sm",
					disabled: settings.mutation !== void 0,
					onClick: () => {
						remove();
					},
					children: t("action.removeKey")
				}) : null]
			});
		}
		//#endregion
		//#region \0dsh-css:src/client/components/Connection.module.css.mjs
		var Connection_module_css_default = {
			"checks": "dshm_lPoPNa_checks",
			"options": "dshm_lPoPNa_options",
			"probe": "dshm_lPoPNa_probe",
			"probeDetail": "dshm_lPoPNa_probeDetail",
			"probeText": "dshm_lPoPNa_probeText",
			"provider": "dshm_lPoPNa_provider",
			"providerChecked": "dshm_lPoPNa_providerChecked",
			"providerDesc": "dshm_lPoPNa_providerDesc",
			"providers": "dshm_lPoPNa_providers",
			"providerTitle": "dshm_lPoPNa_providerTitle",
			"radio": "dshm_lPoPNa_radio",
			"test": "dshm_lPoPNa_test"
		};
		//#endregion
		//#region src/client/components/ConnectionOptions.tsx
		/** Expert, per-profile connection fields; rendered inside the Service card's disclosure. */
		function ConnectionOptions({ id }) {
			const { settings, t } = useSettings();
			const { provider } = settings;
			const patch = (value) => {
				settings.edit((config) => patchActiveProvider(config, value));
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(RowGroup, {
				id,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextField, {
						id: "mineru-api-key-env",
						label: t("field.apiKeyEnv"),
						hint: t("field.apiKeyEnv.hint"),
						value: provider.apiKeyEnv ?? "",
						placeholder: "MINERU_API_KEY",
						onChange: (value) => {
							patch({ apiKeyEnv: provider.type === "official-v4" ? value : value === "" ? void 0 : value });
						}
					}),
					provider.type === "official-v4" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
						id: "mineru-models",
						label: t("field.models"),
						hint: t("field.models.hint"),
						labelsControl: false,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Connection_module_css_default.checks,
							role: "group",
							"aria-labelledby": "mineru-models-label",
							children: PROVIDER_MODELS.map((model) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Checkbox, {
								label: t(model === "vlm" ? "model.vlm" : "model.pipeline"),
								checked: provider.models.includes(model),
								disabled: provider.models.length === 1 && provider.models.includes(model),
								onChange: () => {
									settings.edit((config) => toggleOfficialModel(config, model));
								}
							}, model))
						})
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextField, {
						id: "mineru-version",
						label: t("field.version"),
						hint: t("field.version.hint"),
						value: provider.configuredVersion ?? "",
						placeholder: "4.0.10",
						onChange: (value) => {
							patch({ configuredVersion: value === "" ? void 0 : value });
						}
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SwitchRow, {
						id: "mineru-allow-http",
						label: t("field.allowHttp"),
						hint: t("field.allowHttp.hint"),
						checked: provider.allowInsecureHttp,
						onChange: (allowInsecureHttp) => {
							patch({ allowInsecureHttp });
						}
					})] }),
					provider.type === "self-hosted-legacy-v2" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextField, {
						id: "mineru-backend-pipeline",
						label: t("field.backendPipeline"),
						value: provider.modelMap.pipeline,
						onChange: (pipeline) => {
							patch({ modelMap: {
								...provider.modelMap,
								pipeline
							} });
						}
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextField, {
						id: "mineru-backend-vlm",
						label: t("field.backendVlm"),
						hint: t("field.backend.hint"),
						value: provider.modelMap.vlm,
						onChange: (vlm) => {
							patch({ modelMap: {
								...provider.modelMap,
								vlm
							} });
						}
					})] }) : null
				]
			});
		}
		//#endregion
		//#region src/client/settings-operations.ts
		/** Runs `operation` only if no other credential mutation is pending; an overlapping request is refused. */
		async function exclusive(context, mutation, operation) {
			if (context.lock.current !== void 0) return;
			context.lock.current = mutation;
			context.lockChanged(mutation);
			try {
				await operation();
			} finally {
				context.lock.current = void 0;
				context.lockChanged(void 0);
			}
		}
		/** Saves the config first, then the typed keys; a credential failure keeps the key draft dirty. */
		async function saveSettings(context, state) {
			if (!isDirty(state)) return;
			await exclusive(context, "save", async () => {
				const submitted = state.draft;
				const keys = pendingKeys(state);
				context.dispatch({ type: "saveStarted" });
				try {
					const response = await callRpc(context.rpc, "mineru/config.set", savePayload(state));
					context.dispatch({
						type: "configSaved",
						response,
						submitted
					});
					for (const { reference, value } of keys) await storeCredential(context.credentials, reference, value);
					context.dispatch({
						type: "keysStored",
						keys
					});
					if (keys.length > 0) context.credentialsChanged();
				} catch (error) {
					context.dispatch({
						type: "saveFailed",
						error
					});
				}
			});
		}
		async function removeCredential(context, reference) {
			await exclusive(context, "remove", async () => {
				context.credentialFailed(void 0);
				try {
					await clearCredential(context.credentials, reference);
					context.dispatch({
						type: "keyDraft",
						reference,
						value: ""
					});
				} catch (error) {
					context.credentialFailed(errorMessage(error));
				}
				context.credentialsChanged();
			});
		}
		/** Identity of a connection test: the exact provider draft and the monotonic credential generation. */
		function probeKey(provider, credentialVersion) {
			return JSON.stringify([provider, credentialVersion]);
		}
		/** A result counts only for the identity it was launched with; any other draft or generation reads idle. */
		function currentProbe(result, key) {
			return result?.key === key ? result.state : { kind: "idle" };
		}
		/** A connection test passes only when the service is available and did not reject the key. */
		function probeHealthy(view) {
			return view.available && (view.authentication === "valid" || view.authentication === "not-configured");
		}
		/**
		* Describes a connection test. A failed check keeps the server's sanitized diagnostic as its detail,
		* so an upstream code such as `engine_dead` or `invalid_api_key` stays visible.
		*/
		function describeProbe(state, t) {
			switch (state.kind) {
				case "idle": return;
				case "testing": return {
					dot: "ongoing",
					text: t("action.testing"),
					details: []
				};
				case "failed": return {
					dot: "error",
					text: t("probe.failed", { message: state.message }),
					details: []
				};
				case "done": {
					const { view } = state;
					if (!probeHealthy(view)) {
						const diagnostic = view.diagnostics?.trim();
						return {
							dot: "warning",
							text: t(view.authentication === "invalid" ? "probe.authInvalid" : "probe.unavailable"),
							details: diagnostic ? [diagnostic] : []
						};
					}
					const details = [view.server_version === void 0 ? "" : t("probe.version", { version: view.server_version }), view.available_tiers === void 0 || view.available_tiers.length === 0 ? "" : t("probe.tiers", { tiers: view.available_tiers.join(", ") })].filter(Boolean);
					return {
						dot: "done",
						text: t("probe.ok"),
						details
					};
				}
			}
		}
		/**
		* Tests `provider`; only the latest launch publishes, under its launch identity. Since the credential
		* generation only grows, a response from an older generation can never become current.
		*/
		async function runProbe(rpc, provider, key, sequence, publish) {
			const current = ++sequence.current;
			publish({
				key,
				state: { kind: "testing" }
			});
			try {
				const view = await callRpc(rpc, "mineru/probe", { provider });
				if (sequence.current === current) publish({
					key,
					state: {
						kind: "done",
						view
					}
				});
			} catch (error) {
				if (sequence.current === current) publish({
					key,
					state: {
						kind: "failed",
						message: errorMessage(error)
					}
				});
			}
		}
		//#endregion
		//#region src/client/components/ConnectionTest.tsx
		/** Tests the unsaved draft of the active profile; results expire when that draft or its key changes. */
		function ConnectionTest() {
			const { settings, t } = useSettings();
			const { state, test } = settings.probe;
			const status = describeProbe(state, t);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: Connection_module_css_default.test,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.IconRefreshOutlineRegular, {}),
					disabled: state.kind === "testing",
					onClick: () => {
						test();
					},
					children: t("action.test")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: Connection_module_css_default.probe,
					role: "status",
					children: status === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.StateDot, {
							state: status.dot,
							size: status.dot === "ongoing" ? 12 : 8
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: Connection_module_css_default.probeText,
							children: status.text
						}),
						status.details.map((detail) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: Connection_module_css_default.probeDetail,
							children: detail
						}, detail))
					] })
				})]
			});
		}
		//#endregion
		//#region src/client/components/ProviderPicker.tsx
		const DESCRIPTION = {
			"official-v4": "provider.official.desc",
			"self-hosted-v1": "provider.v1.desc",
			"self-hosted-legacy-v2": "provider.legacy.desc"
		};
		/** Native radio group: arrow keys move the selection, every profile keeps its own draft. */
		function ProviderPicker() {
			const { settings, t } = useSettings();
			const { draft } = settings.state;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
				id: "mineru-provider",
				label: t("field.provider"),
				stacked: true,
				labelsControl: false,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "radiogroup",
					"aria-labelledby": "mineru-provider-label",
					className: Connection_module_css_default.providers,
					children: orderedProviders(draft).map((provider) => {
						const checked = provider.id === draft.activeProvider;
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: cx(Connection_module_css_default.provider, checked && Connection_module_css_default.providerChecked),
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "radio",
									name: "mineru-provider",
									className: Connection_module_css_default.radio,
									value: provider.id,
									checked,
									onChange: () => {
										settings.activate(provider.id);
									}
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: Connection_module_css_default.providerTitle,
									children: t(providerTypeLabelKey(provider.type))
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: Connection_module_css_default.providerDesc,
									children: t(DESCRIPTION[provider.type])
								})
							]
						}, provider.id);
					})
				})
			});
		}
		//#endregion
		//#region src/client/components/ServiceSection.tsx
		function ServiceSection() {
			const { settings, t } = useSettings();
			const [optionsOpen, setOptionsOpen] = (0, react.useState)(false);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Section, {
				name: "service",
				title: t("section.service"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProviderPicker, {}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextField, {
						id: "mineru-base-url",
						type: "url",
						label: t("field.baseURL"),
						value: settings.provider.baseURL,
						placeholder: settings.provider.type === "official-v4" ? "https://mineru.net/api/v4" : "http://localhost:8000",
						onChange: (baseURL) => {
							settings.edit((config) => patchActiveProvider(config, { baseURL }));
						}
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ApiKeyField, {}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConnectionTest, {}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Connection_module_css_default.options,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(DisclosureButton, {
							id: "mineru-connection-options",
							open: optionsOpen,
							onToggle: () => {
								setOptionsOpen((open) => !open);
							},
							children: t("section.connectionOptions")
						}), optionsOpen ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConnectionOptions, { id: "mineru-connection-options" }) : null]
					})
				]
			});
		}
		//#endregion
		//#region src/client/components/ConnectionTab.tsx
		function ConnectionTab() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ServiceSection, {}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ParsingSection, {}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ChunkingSection, {}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(AdvancedSection, {})
			] });
		}
		//#endregion
		//#region \0dsh-css:src/client/components/Storage.module.css.mjs
		var Storage_module_css_default = {
			"dialogBody": "dshm_5AHG4a_dialogBody",
			"dialogFooter": "dshm_5AHG4a_dialogFooter",
			"dialogNote": "dshm_5AHG4a_dialogNote",
			"entries": "dshm_5AHG4a_entries",
			"entry": "dshm_5AHG4a_entry",
			"entryMeta": "dshm_5AHG4a_entryMeta",
			"error": "dshm_5AHG4a_error",
			"foot": "dshm_5AHG4a_foot",
			"path": "dshm_5AHG4a_path",
			"quarantine": "dshm_5AHG4a_quarantine",
			"tile": "dshm_5AHG4a_tile",
			"tileLabel": "dshm_5AHG4a_tileLabel",
			"tileMeta": "dshm_5AHG4a_tileMeta",
			"tiles": "dshm_5AHG4a_tiles",
			"tileValue": "dshm_5AHG4a_tileValue",
			"usage": "dshm_5AHG4a_usage",
			"usageFoot": "dshm_5AHG4a_usageFoot",
			"value": "dshm_5AHG4a_value"
		};
		//#endregion
		//#region src/client/components/CacheSection.tsx
		function CacheSection() {
			const { settings, t } = useSettings();
			const { storage } = settings.state.draft;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Section, {
				name: "cache",
				title: t("section.cache"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SwitchRow, {
						id: "mineru-cache-enabled",
						label: t("field.cacheEnabled"),
						hint: t("field.cacheEnabled.hint"),
						checked: storage.cacheEnabled,
						onChange: (cacheEnabled) => {
							settings.edit((config) => updateConfigSection(config, "storage", { cacheEnabled }));
						}
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(NumberField, { spec: NUMBER_FIELDS.stagingTtl }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
						id: "mineru-storage-root",
						label: t("field.storageRoot"),
						hint: t("field.storageRoot.hint"),
						labelsControl: false,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: Storage_module_css_default.path,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.PathLabel, { path: storage.storageRoot })
						})
					})
				]
			});
		}
		//#endregion
		//#region src/client/components/LimitsSection.tsx
		const LIMITS = [
			{
				key: "maxFileBytes",
				label: "limit.file",
				kind: "bytes"
			},
			{
				key: "maxApiResponseBytes",
				label: "limit.response",
				kind: "bytes"
			},
			{
				key: "maxZipDownloadBytes",
				label: "limit.zipDownload",
				kind: "bytes"
			},
			{
				key: "maxZipEntries",
				label: "limit.zipEntries",
				kind: "count"
			},
			{
				key: "maxZipEntryBytes",
				label: "limit.zipEntry",
				kind: "bytes"
			},
			{
				key: "maxZipTotalBytes",
				label: "limit.zipTotal",
				kind: "bytes"
			},
			{
				key: "maxZipCompressionRatio",
				label: "limit.zipRatio",
				kind: "ratio"
			}
		];
		function formatLimit(value, kind) {
			switch (kind) {
				case "bytes": return formatBytes(value);
				case "count": return value.toLocaleString();
				case "ratio": return value.toLocaleString() + "×";
			}
		}
		/** Startup-fixed limits, shown read-only. */
		function LimitsSection() {
			const { settings, t } = useSettings();
			const [open, setOpen] = (0, react.useState)(false);
			const { limits } = settings.state.draft;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Section, {
				name: "limits",
				title: t("section.limits"),
				hint: t("section.limits.hint"),
				collapsible: {
					open,
					onToggle: () => {
						setOpen((value) => !value);
					}
				},
				children: LIMITS.map((limit) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
					id: "mineru-limit-" + limit.key,
					label: t(limit.label),
					compact: true,
					labelsControl: false,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: Storage_module_css_default.value,
						"data-limit": limit.key,
						children: formatLimit(limits[limit.key], limit.kind)
					})
				}, limit.key))
			});
		}
		/** Read-only preview; the server answers with a confirmation token when deletion would be allowed. */
		function cacheClearPreviewRequest() {
			return {
				dry_run: true,
				diagnostic_limit: 50
			};
		}
		/** Deletion bound to one eligible preview, or undefined when that preview does not permit it. */
		function cacheClearConfirmRequest(preview) {
			if (!preview.dryRun || !preview.eligible || preview.confirmationToken === void 0) return void 0;
			return {
				dry_run: false,
				confirm: true,
				confirmation_token: preview.confirmationToken,
				diagnostic_limit: 50
			};
		}
		function quarantinePreviewRequest(entryIds) {
			return entryIds.length === 0 ? void 0 : {
				entry_ids: [...entryIds],
				dry_run: true
			};
		}
		/** Deletion limited to the entries the preview actually planned. */
		function quarantineConfirmRequest(preview) {
			if (!preview.dryRun || preview.entries.length === 0) return void 0;
			return {
				entry_ids: preview.entries.map((entry) => entry.id),
				dry_run: false,
				confirm: true
			};
		}
		function isPartialArea(area) {
			return !area.complete || area.truncated || area.depthLimitCount > 0;
		}
		function isPartialStatistics(stats) {
			return [
				stats.publishedResults,
				stats.staging,
				stats.quarantine
			].some(isPartialArea);
		}
		function toggleSelection(selected, id) {
			return selected.includes(id) ? selected.filter((candidate) => candidate !== id) : [...selected, id];
		}
		//#endregion
		//#region src/client/maintenance-controller.ts
		/**
		* Storage maintenance flows. Destructive work is always two-step: a dry-run preview opens
		* the dialog, and confirmation sends only what that preview approved.
		*/
		function useMaintenance(rpc) {
			const [busy, setBusy] = (0, react.useState)();
			const [error, setError] = (0, react.useState)();
			const [stats, setStats] = (0, react.useState)();
			const [scan, setScan] = (0, react.useState)();
			const [clearPreview, setClearPreview] = (0, react.useState)();
			const [cleared, setCleared] = (0, react.useState)();
			const [quarantine, setQuarantine] = (0, react.useState)();
			const [selected, setSelected] = (0, react.useState)([]);
			const [cleanupPreview, setCleanupPreview] = (0, react.useState)();
			const [cleaned, setCleaned] = (0, react.useState)();
			const running = (0, react.useRef)(false);
			async function run(task, work) {
				if (running.current) return;
				running.current = true;
				setBusy(task);
				setError(void 0);
				try {
					await work();
				} catch (cause) {
					setError(errorMessage(cause));
				} finally {
					running.current = false;
					setBusy(void 0);
				}
			}
			const refresh = () => run("stats", async () => {
				setStats(await callRpc(rpc, "mineru/storage.stats", {}));
			});
			const listQuarantine = () => run("list", async () => {
				setQuarantine(await callRpc(rpc, "mineru/storage.quarantine.list", { limit: 100 }));
				setSelected([]);
				setCleaned(void 0);
			});
			return {
				busy,
				error,
				stats,
				scan,
				clearPreview,
				cleared,
				quarantine,
				selected,
				cleanupPreview,
				cleaned,
				refresh,
				verify: () => run("verify", async () => {
					setScan(await callRpc(rpc, "mineru/storage.integrity.scan", { diagnostic_limit: 50 }));
				}),
				previewClear: () => run("clearPreview", async () => {
					setCleared(void 0);
					setClearPreview(await callRpc(rpc, "mineru/storage.cache.clear", cacheClearPreviewRequest()));
				}),
				confirmClear: async () => {
					const request = clearPreview === void 0 ? void 0 : cacheClearConfirmRequest(clearPreview);
					if (request === void 0) return;
					let done = false;
					await run("clear", async () => {
						setCleared(await callRpc(rpc, "mineru/storage.cache.clear", request));
						setClearPreview(void 0);
						done = true;
					});
					if (done) await refresh();
				},
				cancelClear: () => {
					setClearPreview(void 0);
				},
				listQuarantine,
				toggle: (id) => {
					setSelected((current) => toggleSelection(current, id));
				},
				selectAll: (all) => {
					setSelected(all ? (quarantine?.entries ?? []).map((entry) => entry.id) : []);
				},
				previewCleanup: () => run("cleanupPreview", async () => {
					const request = quarantinePreviewRequest(selected);
					if (request !== void 0) setCleanupPreview(await callRpc(rpc, "mineru/storage.quarantine.cleanup", request));
				}),
				confirmCleanup: async () => {
					const request = cleanupPreview === void 0 ? void 0 : quarantineConfirmRequest(cleanupPreview);
					if (request === void 0) return;
					let report;
					await run("cleanup", async () => {
						report = await callRpc(rpc, "mineru/storage.quarantine.cleanup", request);
						setCleanupPreview(void 0);
					});
					if (report === void 0) return;
					await listQuarantine();
					setCleaned(report);
					await refresh();
				},
				cancelCleanup: () => {
					setCleanupPreview(void 0);
				}
			};
		}
		//#endregion
		//#region src/client/components/MaintenanceDialogs.tsx
		function ConfirmDialog({ title, body, canConfirm, busy, onCancel, onConfirm }) {
			const { t } = useSettings();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(_deepseek_ai_dsh_client_ui_primitives_client.Modal, {
				open: true,
				title,
				closeLabel: t("action.close"),
				onClose: onCancel,
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: Storage_module_css_default.dialogFooter,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						variant: "ghost",
						size: "md",
						"data-modal-autofocus": true,
						onClick: onCancel,
						children: t("action.cancel")
					}), canConfirm ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						variant: "primary",
						size: "md",
						disabled: busy,
						onClick: onConfirm,
						children: busy ? t("action.working") : t("action.delete")
					}) : null]
				}),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: Storage_module_css_default.dialogBody,
					children: body
				}), canConfirm ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: Storage_module_css_default.dialogNote,
					children: t("dialog.irreversible")
				}) : null]
			});
		}
		function MaintenanceDialogs({ maintenance }) {
			const { t } = useSettings();
			const { clearPreview, cleanupPreview, busy } = maintenance;
			if (clearPreview !== void 0) {
				const allowed = cacheClearConfirmRequest(clearPreview) !== void 0;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConfirmDialog, {
					title: t("dialog.clear.title"),
					body: allowed ? t("dialog.clear.ready", {
						count: clearPreview.plannedCount,
						size: formatBytes(clearPreview.plannedBytes)
					}) : t("dialog.clear.blocked"),
					canConfirm: allowed,
					busy: busy === "clear",
					onCancel: maintenance.cancelClear,
					onConfirm: () => {
						maintenance.confirmClear();
					}
				});
			}
			if (cleanupPreview !== void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConfirmDialog, {
				title: t("dialog.quarantine.title"),
				body: t("dialog.quarantine.body", {
					count: cleanupPreview.plannedCount,
					size: formatBytes(cleanupPreview.plannedBytes)
				}),
				canConfirm: cleanupPreview.entries.length > 0,
				busy: busy === "cleanup",
				onCancel: maintenance.cancelCleanup,
				onConfirm: () => {
					maintenance.confirmCleanup();
				}
			});
			return null;
		}
		//#endregion
		//#region src/client/components/QuarantineList.tsx
		function QuarantineList({ maintenance }) {
			const { t } = useSettings();
			const { quarantine, selected, busy, cleaned } = maintenance;
			if (quarantine === void 0) return null;
			const entries = quarantine.entries;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: Storage_module_css_default.quarantine,
				"data-quarantine": true,
				children: [cleaned === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: Storage_module_css_default.foot,
					role: "status",
					children: t("quarantine.done", { count: cleaned.deletedCount })
				}), entries.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: Storage_module_css_default.foot,
					children: t("quarantine.empty")
				}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Checkbox, {
						label: t("quarantine.selectAll"),
						checked: selected.length === entries.length,
						onChange: maintenance.selectAll
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
						className: Storage_module_css_default.entries,
						children: entries.map((entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
							className: Storage_module_css_default.entry,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Checkbox, {
								label: entry.id,
								checked: selected.includes(entry.id),
								onChange: () => {
									maintenance.toggle(entry.id);
								}
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Storage_module_css_default.entryMeta,
								children: formatBytes(entry.byteUsage)
							})]
						}, entry.id))
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						variant: "outline",
						size: "sm",
						disabled: busy !== void 0 || selected.length === 0,
						onClick: () => {
							maintenance.previewCleanup();
						},
						children: busy === "cleanupPreview" ? t("action.working") : t("action.deleteSelected")
					}) })
				] })]
			});
		}
		//#endregion
		//#region src/client/components/UsageSummary.tsx
		const AREAS = [
			{
				key: "publishedResults",
				label: "usage.results"
			},
			{
				key: "staging",
				label: "usage.staging"
			},
			{
				key: "quarantine",
				label: "usage.quarantine"
			}
		];
		function Tile({ label, area }) {
			const { t } = useSettings();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: Storage_module_css_default.tile,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: Storage_module_css_default.tileLabel,
						children: label
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: Storage_module_css_default.tileValue,
						children: area === void 0 ? "—" : formatBytes(area.byteUsage, isPartialArea(area))
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: Storage_module_css_default.tileMeta,
						children: area === void 0 ? " " : t("usage.items", { count: area.logicalEntryCount })
					})
				]
			});
		}
		function UsageSummary({ maintenance }) {
			const { t } = useSettings();
			const { stats, busy } = maintenance;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: Storage_module_css_default.usage,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: Storage_module_css_default.tiles,
					children: AREAS.map((area) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tile, {
						label: t(area.label),
						area: stats?.[area.key]
					}, area.key))
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: Storage_module_css_default.usageFoot,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: Storage_module_css_default.foot,
						role: "status",
						children: stats !== void 0 && isPartialStatistics(stats) ? t("usage.incomplete") : null
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						variant: "ghost",
						size: "sm",
						icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.IconRefreshOutlineRegular, {}),
						disabled: busy !== void 0,
						onClick: () => {
							maintenance.refresh();
						},
						children: busy === "stats" ? t("action.working") : t("action.refresh")
					})]
				})]
			});
		}
		//#endregion
		//#region src/client/components/MaintenanceSection.tsx
		/** Usage, integrity check, cache clear and quarantine; loads usage the first time the tab is shown. */
		function MaintenanceSection({ visible }) {
			const { rpc, t } = useSettings();
			const maintenance = useMaintenance(rpc);
			const { busy, scan, cleared, stats } = maintenance;
			const idle = busy === void 0;
			const firstLoad = visible && stats === void 0 && busy === void 0 && maintenance.error === void 0;
			(0, react.useEffect)(() => {
				if (firstLoad) maintenance.refresh();
			}, [firstLoad, maintenance]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Section, {
				name: "maintenance",
				title: t("section.maintenance"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(UsageSummary, { maintenance }),
					maintenance.error === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: Storage_module_css_default.error,
						role: "alert",
						children: maintenance.error
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
						id: "mineru-verify",
						label: t("maint.verify"),
						hint: scan === void 0 ? t("maint.verify.hint") : t("verify.result", {
							valid: scan.validCount,
							corrupt: scan.corruptCount,
							missing: scan.missingCount,
							unreadable: scan.unreadableCount
						}),
						compact: true,
						labelsControl: false,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							variant: "outline",
							size: "sm",
							icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.IconCheckCircleOutlineRegular, {}),
							disabled: !idle,
							onClick: () => {
								maintenance.verify();
							},
							children: busy === "verify" ? t("action.working") : t("action.verify")
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
						id: "mineru-clear",
						label: t("maint.clear"),
						hint: cleared === void 0 ? t("maint.clear.hint") : t("clear.done", {
							count: cleared.deletedCount,
							size: formatBytes(cleared.deletedBytes)
						}),
						compact: true,
						labelsControl: false,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							variant: "outline",
							size: "sm",
							icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.IconTrashOutlineRegular, {}),
							disabled: !idle,
							onClick: () => {
								maintenance.previewClear();
							},
							children: busy === "clearPreview" ? t("action.working") : t("action.clear")
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
						id: "mineru-quarantine",
						label: t("maint.quarantine"),
						hint: t("maint.quarantine.hint"),
						compact: true,
						labelsControl: false,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							variant: "outline",
							size: "sm",
							disabled: !idle,
							onClick: () => {
								maintenance.listQuarantine();
							},
							children: busy === "list" ? t("action.working") : t("action.review")
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(QuarantineList, { maintenance }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(MaintenanceDialogs, { maintenance })
				]
			});
		}
		//#endregion
		//#region src/client/components/StorageTab.tsx
		function StorageTab({ visible }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CacheSection, {}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(MaintenanceSection, { visible }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(LimitsSection, {})
			] });
		}
		//#endregion
		//#region src/client/settings-controller.ts
		const SAVED_NOTICE_MS = 2400;
		/** Credential status for one reference, re-read when the reference or `version` changes. */
		function useCredentialView(credentials, reference, version) {
			const [result, setResult] = (0, react.useState)();
			const key = reference === void 0 ? "" : reference + "#" + String(version);
			(0, react.useEffect)(() => {
				if (reference === void 0) return;
				let cancelled = false;
				describeCredential(credentials, reference).then((view) => {
					if (!cancelled) setResult({
						key,
						state: {
							kind: "ready",
							view
						}
					});
				}, (error) => {
					if (!cancelled) setResult({
						key,
						state: {
							kind: "failed",
							message: errorMessage(error)
						}
					});
				});
				return () => {
					cancelled = true;
				};
			}, [
				credentials,
				reference,
				key
			]);
			if (reference === void 0) return { kind: "none" };
			return result?.key === key ? result.state : { kind: "loading" };
		}
		/** Probe results are bound to the exact provider draft and credential generation they tested. */
		function useProbe(rpc, provider, credentialVersion) {
			const [result, setResult] = (0, react.useState)();
			const sequence = (0, react.useRef)(0);
			const key = probeKey(provider, credentialVersion);
			const test = async () => {
				if (provider !== void 0) await runProbe(rpc, provider, key, sequence, setResult);
			};
			return {
				state: currentProbe(result, key),
				test
			};
		}
		function useSettingsController({ rpc, credentials }) {
			const [load, setLoad] = (0, react.useState)({ kind: "loading" });
			const [state, dispatch] = (0, react.useReducer)(settingsReducer, null);
			const [credentialVersion, setCredentialVersion] = (0, react.useState)(0);
			const [credentialError, setCredentialError] = (0, react.useState)();
			const [mutation, setMutation] = (0, react.useState)();
			const lock = (0, react.useRef)(void 0);
			const loadSequence = (0, react.useRef)(0);
			const reload = (0, react.useCallback)(async () => {
				const current = ++loadSequence.current;
				setLoad({ kind: "loading" });
				try {
					const response = await callRpc(rpc, "mineru/config.get", {});
					if (loadSequence.current !== current) return;
					dispatch({
						type: "loaded",
						response
					});
					setLoad({ kind: "ready" });
				} catch (error) {
					if (loadSequence.current === current) setLoad({
						kind: "failed",
						message: errorMessage(error)
					});
				}
			}, [rpc]);
			(0, react.useEffect)(() => {
				reload();
			}, [reload]);
			const statusKind = state?.status.kind;
			(0, react.useEffect)(() => {
				if (statusKind !== "saved") return;
				const timer = setTimeout(() => {
					dispatch({ type: "savedNoticeExpired" });
				}, SAVED_NOTICE_MS);
				return () => {
					clearTimeout(timer);
				};
			}, [statusKind]);
			const provider = state === null ? void 0 : activeProviderOf(state.draft);
			const reference = credentialReference(provider);
			const credential = useCredentialView(credentials, reference, credentialVersion);
			const probe = useProbe(rpc, provider, credentialVersion);
			const operations = {
				rpc,
				credentials,
				dispatch,
				lock,
				lockChanged: setMutation,
				credentialsChanged: () => {
					setCredentialVersion((version) => version + 1);
				},
				credentialFailed: setCredentialError
			};
			const save = async () => {
				if (state !== null) await saveSettings(operations, state);
			};
			const removeKey = async () => {
				if (reference !== void 0) await removeCredential(operations, reference);
			};
			return {
				load,
				reload,
				state,
				provider,
				credential: {
					reference,
					state: credential,
					error: credentialError,
					remove: removeKey
				},
				probe,
				/** Pending Save or key removal; conflicting controls stay disabled meanwhile. */
				mutation,
				edit: (update) => {
					dispatch({
						type: "edit",
						update
					});
				},
				activate: (providerId) => {
					dispatch({
						type: "activate",
						providerId
					});
				},
				setKeyDraft: (keyReference, value) => {
					dispatch({
						type: "keyDraft",
						reference: keyReference,
						value
					});
				},
				discard: () => {
					dispatch({ type: "discard" });
				},
				save
			};
		}
		//#endregion
		//#region \0dsh-css:src/client/SettingsPage.module.css.mjs
		var SettingsPage_module_css_default = {
			"notice": "dshm_zsN88G_notice",
			"noticeText": "dshm_zsN88G_noticeText",
			"page": "dshm_zsN88G_page",
			"panel": "dshm_zsN88G_panel"
		};
		//#endregion
		//#region src/client/SettingsPage.tsx
		function SettingsPage({ rpc, credentials, t }) {
			const settings = useSettingsController({
				rpc,
				credentials
			});
			const [tab, setTab] = (0, react.useState)("connection");
			if (settings.load.kind === "failed") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: SettingsPage_module_css_default.page,
				"data-plugin-detail": "@adoniszeng/dsh-mineru",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: SettingsPage_module_css_default.notice,
					role: "alert",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: SettingsPage_module_css_default.noticeText,
						children: t("page.loadFailed", { message: settings.load.message })
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						variant: "outline",
						size: "sm",
						onClick: () => {
							settings.reload();
						},
						children: t("action.retry")
					})]
				})
			});
			if (settings.state === null || settings.provider === void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: SettingsPage_module_css_default.page,
				"data-plugin-detail": "@adoniszeng/dsh-mineru",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: SettingsPage_module_css_default.noticeText,
					role: "status",
					children: t("page.loading")
				})
			});
			const tabs = [{
				value: "connection",
				label: t("tab.connection"),
				id: "mineru-tab-connection",
				panelId: "mineru-panel-connection"
			}, {
				value: "storage",
				label: t("tab.storage"),
				id: "mineru-tab-storage",
				panelId: "mineru-panel-storage"
			}];
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsContext.Provider, {
				value: {
					settings,
					rpc,
					t
				},
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: SettingsPage_module_css_default.page,
					"data-plugin-detail": "@adoniszeng/dsh-mineru",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SegmentedTabs, {
							items: tabs,
							value: tab,
							onChange: setTab,
							label: t("page.tabs")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							id: "mineru-panel-connection",
							role: "tabpanel",
							"aria-labelledby": "mineru-tab-connection",
							className: SettingsPage_module_css_default.panel,
							hidden: tab !== "connection",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConnectionTab, {})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							id: "mineru-panel-storage",
							role: "tabpanel",
							"aria-labelledby": "mineru-tab-storage",
							className: SettingsPage_module_css_default.panel,
							hidden: tab !== "storage",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StorageTab, { visible: tab === "storage" })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ActionBar, {})
					]
				})
			});
		}
		//#endregion
		//#region src/client/locales.ts
		const NS = "dsh-mineru";
		const en = {
			"page.loading": "Loading settings…",
			"page.loadFailed": "Couldn't load settings: {message}",
			"page.tabs": "MinerU settings",
			"tab.connection": "Service & parsing",
			"tab.storage": "Storage",
			"action.retry": "Try again",
			"action.save": "Save",
			"action.discard": "Discard",
			"action.reload": "Reload",
			"action.cancel": "Cancel",
			"action.close": "Close",
			"action.delete": "Delete",
			"action.working": "Working…",
			"bar.unsaved": "Unsaved changes",
			"bar.saving": "Saving…",
			"bar.saved": "Saved",
			"bar.failed": "Couldn't save: {message}",
			"bar.conflict": "Settings were changed elsewhere. Reload to continue.",
			"section.service": "Service",
			"section.parsing": "Parsing defaults",
			"section.parsing.v1": "The server picks models and extraction details.",
			"section.advanced": "Advanced",
			"section.cache": "Cache",
			"section.chunking": "Long PDF splitting",
			"section.chunking.hint": "Splits PDFs that exceed the per-request page cap into page-range requests and merges them into one cached result.",
			"field.chunkingEnabled": "Auto-split over-limit PDFs",
			"field.chunkingEnabled.hint": "Applies to PDF files only; page numbers in merged results stay aligned with the original PDF.",
			"field.chunkingCacheChunks": "Cache intermediate chunks",
			"field.chunkingCacheChunks.hint": "Off: chunks live only in temporary staging and are removed after merge. On: chunk results are kept in cache for reuse on retry, using extra disk space.",
			"field.maxPagesPerRequest": "Pages per chunk",
			"field.maxPagesPerRequest.hint": "Maximum pages requested from the upstream service per split task.",
			"section.maintenance": "Maintenance",
			"section.limits": "Safety limits",
			"section.limits.hint": "Read-only. Set at startup; restart to change.",
			"field.provider": "Provider",
			"provider.official": "MinerU Cloud",
			"provider.official.desc": "Official API, needs a key",
			"provider.v1": "Self-hosted 4.x",
			"provider.v1.desc": "MinerU 4.1 or later (Tasks API)",
			"provider.legacy": "Self-hosted 3.x",
			"provider.legacy.desc": "Legacy task API",
			"field.baseURL": "Server URL",
			"field.apiKey": "API key",
			"apiKey.placeholderEmpty": "Paste your API key",
			"apiKey.placeholderStored": "Saved. Type to replace",
			"apiKey.hintRequired": "Kept by DeepSeek Harness, never written to this config.",
			"apiKey.hintOptional": "Optional. Only if your server asks for one.",
			"apiKey.readOnly": "Comes from the environment and can't be changed here.",
			"apiKey.noReference": "Set a credential name under Connection options first.",
			"apiKey.checking": "Checking…",
			"apiKey.stored": "Saved",
			"apiKey.missing": "Not set",
			"apiKey.envOnly": "Read-only",
			"action.removeKey": "Remove key",
			"action.test": "Test connection",
			"action.testing": "Testing…",
			"probe.ok": "Connected",
			"probe.version": "Server {version}",
			"probe.tiers": "Tiers: {tiers}",
			"probe.authInvalid": "API key was rejected",
			"probe.unavailable": "Service unavailable",
			"probe.failed": "Couldn't connect: {message}",
			"section.connectionOptions": "Connection options",
			"field.apiKeyEnv": "Credential name",
			"field.apiKeyEnv.hint": "The name your key is stored under. Profiles can share one.",
			"field.version": "Version tag",
			"field.version.hint": "Change it after upgrading the server so old cached results aren't reused.",
			"field.allowHttp": "Allow plain HTTP",
			"field.allowHttp.hint": "Only for servers on this machine or a private network.",
			"field.backendPipeline": "Pipeline backend",
			"field.backendVlm": "VLM backend",
			"field.backend.hint": "Backend names sent to the 3.x server, such as hybrid-engine.",
			"field.models": "Enabled models",
			"field.models.hint": "Keep at least one.",
			"field.model": "Model",
			"field.model.hint": "VLM is recommended for complex layouts and formulas.",
			"model.pipeline": "Pipeline",
			"model.vlm": "VLM",
			"field.parseMethod": "Parsing mode",
			"field.parseMethod.hint": "Auto leaves OCR off; choose OCR for scanned or image-only PDFs.",
			"parse.auto": "Auto (no OCR)",
			"parse.txt": "Text layer",
			"parse.ocr": "OCR",
			"adjusted.parseMethod": "MinerU Cloud can't use the text layer, so this switched to Auto (no OCR).",
			"adjusted.model": "This model isn't enabled for MinerU Cloud, so it was switched.",
			"adjusted.language": "This language isn't documented for MinerU Cloud, so it was reset.",
			"field.language": "Document language",
			"field.language.hint": "Used by the pipeline and VLM models; pick the main language of the PDF.",
			"language.ch": "Chinese / English / Traditional (ch)",
			"language.ch_server": "Chinese / English / Traditional / Japanese (ch_server)",
			"language.en": "English (en)",
			"language.japan": "Japanese (japan)",
			"language.korean": "Korean (korean)",
			"language.chinese_cht": "Traditional Chinese (chinese_cht)",
			"language.ta": "Tamil (ta)",
			"language.te": "Telugu (te)",
			"language.ka": "Kannada (ka)",
			"language.el": "Greek (el)",
			"language.th": "Thai (th)",
			"language.latin": "Latin script (latin)",
			"language.arabic": "Arabic script (arabic)",
			"language.cyrillic": "Cyrillic script (cyrillic)",
			"language.east_slavic": "East Slavic (east_slavic)",
			"language.devanagari": "Devanagari script (devanagari)",
			"field.formula": "Formulas",
			"field.formula.hint": "Recognize math as LaTeX.",
			"field.table": "Tables",
			"field.table.hint": "Keep table structure.",
			"field.tier": "Quality tier",
			"field.tier.hint": "Available tiers depend on the server.",
			"tier.default": "Server default",
			"tier.flash": "Flash · fastest",
			"tier.basic": "Basic · lightweight",
			"tier.standard": "Standard · recommended",
			"tier.advanced": "Advanced · most thorough",
			"field.pollInterval": "Status check interval",
			"field.requestTimeout": "Request timeout",
			"field.retryAttempts": "Attempts per request",
			"field.retryDelay": "Retry delay",
			"field.maxChars": "Characters per read",
			"field.maxImages": "Images per read",
			"field.range": "Enter a value from {min} to {max}.",
			"unit.seconds": "s",
			"unit.ms": "ms",
			"unit.times": "times",
			"unit.chars": "chars",
			"unit.images": "images",
			"unit.pages": "pages",
			"unit.hours": "h",
			"action.restoreDefaults": "Restore defaults",
			"restoreDefaults.hint": "Resets the values above. Save to apply.",
			"field.cacheEnabled": "Reuse parsed results",
			"field.cacheEnabled.hint": "Files parsed before aren't parsed again.",
			"field.stagingTtl": "Keep unfinished uploads",
			"field.stagingTtl.hint": "Leftovers older than this are cleaned up.",
			"field.storageRoot": "Location",
			"field.storageRoot.hint": "Set at startup.",
			"limit.file": "Source file",
			"limit.response": "API response",
			"limit.zipDownload": "Result archive",
			"limit.zipEntries": "Archive entries",
			"limit.zipEntry": "Single entry",
			"limit.zipTotal": "Unpacked total",
			"limit.zipRatio": "Compression ratio",
			"usage.results": "Parsed results",
			"usage.staging": "Staging",
			"usage.quarantine": "Quarantine",
			"usage.items": "Items: {count}",
			"usage.incomplete": "The scan stopped early; totals are minimums.",
			"action.refresh": "Refresh",
			"maint.verify": "Check integrity",
			"maint.verify.hint": "Read-only scan of cached results.",
			"action.verify": "Check",
			"verify.result": "{valid} OK · {corrupt} damaged · {missing} missing · {unreadable} unreadable",
			"maint.clear": "Clear cache",
			"maint.clear.hint": "Deletes every parsed result. You'll see what goes first.",
			"action.clear": "Clear…",
			"clear.done": "Deleted {count} results ({size}).",
			"maint.quarantine": "Quarantine",
			"maint.quarantine.hint": "Damaged results set aside by checks.",
			"action.review": "Review",
			"quarantine.empty": "Quarantine is empty.",
			"quarantine.selectAll": "Select all",
			"action.deleteSelected": "Delete selected…",
			"quarantine.done": "Removed from quarantine: {count}",
			"dialog.irreversible": "This can't be undone.",
			"dialog.clear.title": "Clear cache?",
			"dialog.clear.ready": "Results to delete: {count} ({size}).",
			"dialog.clear.blocked": "Parsing is in progress. Try again when it finishes.",
			"dialog.quarantine.title": "Delete quarantined entries?",
			"dialog.quarantine.body": "Selected: {count} ({size}). They will be permanently deleted."
		};
		/** Every key mirrors `en`; the type rejects a missing or extra translation. */
		const zh = {
			"page.loading": "正在加载设置…",
			"page.loadFailed": "无法加载设置：{message}",
			"page.tabs": "MinerU 设置",
			"tab.connection": "服务与解析",
			"tab.storage": "存储",
			"action.retry": "重试",
			"action.save": "保存",
			"action.discard": "放弃",
			"action.reload": "重新加载",
			"action.cancel": "取消",
			"action.close": "关闭",
			"action.delete": "删除",
			"action.working": "处理中…",
			"bar.unsaved": "有未保存的修改",
			"bar.saving": "正在保存…",
			"bar.saved": "已保存",
			"bar.failed": "保存失败：{message}",
			"bar.conflict": "设置已在别处修改，请重新加载。",
			"section.service": "解析服务",
			"section.parsing": "默认解析",
			"section.parsing.v1": "模型与提取细节由服务端决定。",
			"section.advanced": "高级",
			"section.cache": "缓存",
			"section.chunking": "长 PDF 自动分段",
			"section.chunking.hint": "将超过单次页数上限的 PDF 按页码范围分段请求，再合并为一份缓存结果。",
			"field.chunkingEnabled": "自动分段超限 PDF",
			"field.chunkingEnabled.hint": "仅对 PDF 文件生效；合并后的页码与原 PDF 物理页码保持一致。",
			"field.chunkingCacheChunks": "缓存中间分片结果",
			"field.chunkingCacheChunks.hint": "关闭：分片只放临时暂存区，合并发布后自动清理。开启：分片单独入缓存以便重试复用，会占用更多磁盘空间。",
			"field.maxPagesPerRequest": "每段最大页数",
			"field.maxPagesPerRequest.hint": "每次向上游服务提交的单个分段最多包含多少页。",
			"section.maintenance": "维护",
			"section.limits": "安全上限",
			"section.limits.hint": "只读。启动时确定，修改后需重启。",
			"field.provider": "服务类型",
			"provider.official": "MinerU 云服务",
			"provider.official.desc": "官方 API，需要 API Key",
			"provider.v1": "自部署 4.x",
			"provider.v1.desc": "MinerU 4.1 及以上（Tasks API）",
			"provider.legacy": "自部署 3.x",
			"provider.legacy.desc": "旧版任务接口",
			"field.baseURL": "服务地址",
			"field.apiKey": "API Key",
			"apiKey.placeholderEmpty": "粘贴 API Key",
			"apiKey.placeholderStored": "已保存，输入可替换",
			"apiKey.hintRequired": "由 DeepSeek Harness 保管，不写入此配置。",
			"apiKey.hintOptional": "可选，仅在服务端要求时填写。",
			"apiKey.readOnly": "来自环境变量，无法在此修改。",
			"apiKey.noReference": "请先在“连接选项”中设置凭据名称。",
			"apiKey.checking": "检查中…",
			"apiKey.stored": "已保存",
			"apiKey.missing": "未设置",
			"apiKey.envOnly": "只读",
			"action.removeKey": "移除密钥",
			"action.test": "测试连接",
			"action.testing": "测试中…",
			"probe.ok": "连接正常",
			"probe.version": "服务端 {version}",
			"probe.tiers": "档位：{tiers}",
			"probe.authInvalid": "API Key 无效",
			"probe.unavailable": "服务不可用",
			"probe.failed": "连接失败：{message}",
			"section.connectionOptions": "连接选项",
			"field.apiKeyEnv": "凭据名称",
			"field.apiKeyEnv.hint": "密钥的存储名称，多个配置可共用。",
			"field.version": "版本标记",
			"field.version.hint": "升级服务端后修改，避免复用旧的缓存结果。",
			"field.allowHttp": "允许 HTTP 明文连接",
			"field.allowHttp.hint": "仅用于本机或内网服务。",
			"field.backendPipeline": "Pipeline 后端",
			"field.backendVlm": "VLM 后端",
			"field.backend.hint": "发送给 3.x 服务的后端名称，如 hybrid-engine。",
			"field.models": "可用模型",
			"field.models.hint": "至少保留一个。",
			"field.model": "模型",
			"field.model.hint": "官方推荐 VLM，复杂版式与公式通常更准确。",
			"model.pipeline": "Pipeline 流水线",
			"model.vlm": "VLM 视觉模型",
			"field.parseMethod": "解析方式",
			"field.parseMethod.hint": "“自动”不会强制开启 OCR；扫描件或图片型 PDF 请选择 OCR。",
			"parse.auto": "自动（不强制 OCR）",
			"parse.txt": "文本层",
			"parse.ocr": "OCR 识别",
			"adjusted.parseMethod": "MinerU 云服务不支持文本层，已改为自动（不强制 OCR）。",
			"adjusted.model": "该模型未在云服务中启用，已自动切换。",
			"adjusted.language": "MinerU 云服务不支持该文档语言，已重置。",
			"field.language": "文档语言",
			"field.language.hint": "用于 Pipeline 和 VLM 模型；请选择 PDF 的主要语言。",
			"language.ch": "中文 / 英文 / 繁体（ch）",
			"language.ch_server": "中文 / 英文 / 繁体 / 日文（ch_server）",
			"language.en": "英文（en）",
			"language.japan": "日文为主（japan）",
			"language.korean": "韩文（korean）",
			"language.chinese_cht": "繁体中文为主（chinese_cht）",
			"language.ta": "泰米尔文（ta）",
			"language.te": "泰卢固文（te）",
			"language.ka": "卡纳达文（ka）",
			"language.el": "希腊文（el）",
			"language.th": "泰文（th）",
			"language.latin": "拉丁语系（latin）",
			"language.arabic": "阿拉伯语系（arabic）",
			"language.cyrillic": "西里尔语系（cyrillic）",
			"language.east_slavic": "东斯拉夫语系（east_slavic）",
			"language.devanagari": "天城文语系（devanagari）",
			"field.formula": "公式识别",
			"field.formula.hint": "将数学公式识别为 LaTeX。",
			"field.table": "表格识别",
			"field.table.hint": "保留表格结构。",
			"field.tier": "解析档位",
			"field.tier.hint": "可用档位取决于服务端部署。",
			"tier.default": "服务端默认",
			"tier.flash": "Flash · 最快",
			"tier.basic": "Basic · 轻量",
			"tier.standard": "Standard · 推荐",
			"tier.advanced": "Advanced · 最精细",
			"field.pollInterval": "状态轮询间隔",
			"field.requestTimeout": "请求超时",
			"field.retryAttempts": "单次请求尝试次数",
			"field.retryDelay": "重试间隔",
			"field.maxChars": "单次读取字符数",
			"field.maxImages": "单次读取图片数",
			"field.range": "请输入 {min} 到 {max} 之间的值。",
			"unit.seconds": "秒",
			"unit.ms": "毫秒",
			"unit.times": "次",
			"unit.chars": "字符",
			"unit.images": "张",
			"unit.pages": "页",
			"unit.hours": "小时",
			"action.restoreDefaults": "恢复默认值",
			"restoreDefaults.hint": "重置以上数值，保存后生效。",
			"field.cacheEnabled": "复用解析结果",
			"field.cacheEnabled.hint": "解析过的文件不再重复解析。",
			"field.stagingTtl": "未完成上传保留时长",
			"field.stagingTtl.hint": "超过该时长的残留文件会被清理。",
			"field.storageRoot": "存储位置",
			"field.storageRoot.hint": "启动时确定。",
			"limit.file": "源文件",
			"limit.response": "API 响应",
			"limit.zipDownload": "结果压缩包",
			"limit.zipEntries": "压缩包条目数",
			"limit.zipEntry": "单个条目",
			"limit.zipTotal": "解压总量",
			"limit.zipRatio": "压缩比",
			"usage.results": "解析结果",
			"usage.staging": "暂存区",
			"usage.quarantine": "隔离区",
			"usage.items": "{count} 项",
			"usage.incomplete": "扫描提前结束，以上为最低值。",
			"action.refresh": "刷新",
			"maint.verify": "完整性检查",
			"maint.verify.hint": "只读扫描缓存结果，不修改文件。",
			"action.verify": "检查",
			"verify.result": "{valid} 正常 · {corrupt} 损坏 · {missing} 缺失 · {unreadable} 不可读",
			"maint.clear": "清空缓存",
			"maint.clear.hint": "删除所有解析结果，执行前会先预览。",
			"action.clear": "清空…",
			"clear.done": "已删除 {count} 个结果（{size}）。",
			"maint.quarantine": "隔离区",
			"maint.quarantine.hint": "检查中发现并移出的损坏结果。",
			"action.review": "查看",
			"quarantine.empty": "隔离区为空。",
			"quarantine.selectAll": "全选",
			"action.deleteSelected": "删除所选…",
			"quarantine.done": "已从隔离区删除 {count} 项",
			"dialog.irreversible": "此操作无法撤销。",
			"dialog.clear.title": "清空缓存？",
			"dialog.clear.ready": "将删除 {count} 个结果（{size}）。",
			"dialog.clear.blocked": "有解析任务正在进行，请完成后再试。",
			"dialog.quarantine.title": "删除隔离条目？",
			"dialog.quarantine.body": "已选 {count} 项（{size}），将被永久删除。"
		};
		//#endregion
		//#region src/client/index.ts
		const inject = [
			"slots",
			"locale",
			"connection",
			"remote",
			"remote:credentials"
		];
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, {
				zh,
				en
			}), "dsh-mineru: dictionaries");
			const connection = ctx.get("connection");
			if (connection === void 0) throw new Error("dsh-mineru: connection service is unavailable");
			const injected = () => ({
				rpc: connection.rpc,
				credentials: ctx.remote.credentials
			});
			ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
				name: "plugins.bundle.config",
				key: "@adoniszeng/dsh-mineru",
				locale: NS,
				inject: injected
			}, SettingsPage));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	},
	meta: () => ({ stylesheets: {
		"src/client/components/ActionBar.module.css": { text: () => ".dshm_C6XeSq_dock{z-index:1;pointer-events:none;justify-content:center;display:flex;position:sticky;bottom:16px}.dshm_C6XeSq_bar{box-sizing:border-box;border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-layer-2);width:min(100%,560px);box-shadow:var(--dsw-elevation-prominent);pointer-events:auto;border:0;align-items:center;gap:8px;margin:0;padding:6px 6px 6px 16px;animation:.16s ease-out dshm_C6XeSq_rise;display:flex}.dshm_C6XeSq_status{white-space:nowrap;text-overflow:ellipsis;min-width:0;color:var(--dsw-alias-label-secondary);flex:1;margin:0;font-size:13px;line-height:20px;overflow:hidden}.dshm_C6XeSq_problem{color:var(--dsw-alias-state-error-primary)}.dshm_C6XeSq_saved{width:auto;color:var(--dsw-alias-state-success-primary);gap:6px;padding:8px 14px;font-size:13px;line-height:20px}@keyframes dshm_C6XeSq_rise{0%{opacity:0;transform:translateY(8px)}}@media (prefers-reduced-motion:reduce){.dshm_C6XeSq_bar{animation:none}}" },
		"src/client/components/Connection.module.css": { text: () => ".dshm_lPoPNa_providers{flex:100%;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:8px;display:grid}.dshm_lPoPNa_provider{border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-layer-1);cursor:pointer;flex-direction:column;gap:2px;padding:10px 12px;display:flex;position:relative}.dshm_lPoPNa_provider:hover{background:var(--dsw-alias-interactive-bg-hover)}.dshm_lPoPNa_providerChecked,.dshm_lPoPNa_providerChecked:hover{border-color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 .5px var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}.dshm_lPoPNa_provider:has(.dshm_lPoPNa_radio:focus-visible){outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}.dshm_lPoPNa_radio{opacity:0;cursor:pointer;margin:0;position:absolute;inset:0}.dshm_lPoPNa_providerTitle{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500;line-height:20px}.dshm_lPoPNa_providerDesc{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}.dshm_lPoPNa_test{flex-wrap:wrap;align-items:center;gap:8px 12px;padding:12px 0;display:flex}.dshm_lPoPNa_probe{flex-wrap:wrap;align-items:center;gap:4px 8px;min-width:0;margin:0;font-size:12px;line-height:18px;display:flex}.dshm_lPoPNa_probeText{color:var(--dsw-alias-label-primary)}.dshm_lPoPNa_probeDetail{color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}.dshm_lPoPNa_probeDetail:before{content:\"·\";margin-right:8px}.dshm_lPoPNa_options{flex-direction:column;padding:10px 0;display:flex}.dshm_lPoPNa_options>:nth-child(2){margin-top:6px}.dshm_lPoPNa_checks{flex-wrap:wrap;gap:16px;display:flex}" },
		"src/client/components/Field.module.css": { text: () => ".dshm_Lv_I3G_section{flex-direction:column;gap:8px;display:flex}.dshm_Lv_I3G_sectionHead{flex-direction:column;gap:2px;padding:0 4px;display:flex}.dshm_Lv_I3G_sectionTitle{color:var(--dsw-alias-label-primary);margin:0;font-size:14px;font-weight:500;line-height:20px}.dshm_Lv_I3G_sectionHint,.dshm_Lv_I3G_hint,.dshm_Lv_I3G_note{color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px;line-height:18px}.dshm_Lv_I3G_card{box-sizing:border-box;border:.5px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-xl);background:var(--dsw-alias-settings-card-fill);padding:4px 16px;container-type:inline-size}.dshm_Lv_I3G_row{grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px 16px;padding:12px 0;display:grid}.dshm_Lv_I3G_card>*+*,.dshm_Lv_I3G_group>*+*{border-top:.5px solid var(--dsw-alias-border-l2)}.dshm_Lv_I3G_footer{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px 16px;padding:12px 0;display:flex}.dshm_Lv_I3G_group{flex-direction:column;display:flex}.dshm_Lv_I3G_stacked{grid-template-columns:minmax(0,1fr)}.dshm_Lv_I3G_text{flex-direction:column;gap:2px;min-width:0;display:flex}.dshm_Lv_I3G_label{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500;line-height:20px}.dshm_Lv_I3G_control{flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:8px;min-width:0;display:flex}.dshm_Lv_I3G_stacked .dshm_Lv_I3G_control{justify-content:flex-start}.dshm_Lv_I3G_note{text-align:end;color:var(--dsw-alias-state-warn-label);flex-basis:100%}.dshm_Lv_I3G_stacked .dshm_Lv_I3G_note{text-align:start}.dshm_Lv_I3G_error{text-align:end;color:var(--dsw-alias-state-error-primary);grid-column:1/-1;margin:0;font-size:12px;line-height:18px}.dshm_Lv_I3G_input{box-sizing:border-box;flex:240px;min-width:0}.dshm_Lv_I3G_selectWrap{display:inline-flex;position:relative}.dshm_Lv_I3G_select{appearance:none;box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-1);min-width:200px;height:32px;font:inherit;color:var(--dsw-alias-label-primary);cursor:pointer;padding:0 32px 0 10px;font-size:14px;line-height:22px}.dshm_Lv_I3G_select:focus-visible{border-color:var(--dsw-alias-state-business-primary);outline:none}.dshm_Lv_I3G_selectIcon{pointer-events:none;color:var(--dsw-alias-label-tertiary);position:absolute;top:8px;right:10px}.dshm_Lv_I3G_number{align-items:center;gap:8px;display:inline-flex}.dshm_Lv_I3G_numberInput{box-sizing:border-box;width:112px}.dshm_Lv_I3G_unit{min-width:48px;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}.dshm_Lv_I3G_sectionToggle{border-radius:var(--dsw-radius-sm);font:inherit;color:inherit;cursor:pointer;background:0 0;border:0;align-items:center;gap:4px;margin:0 -4px;padding:0 4px;display:inline-flex}.dshm_Lv_I3G_disclosure{border-radius:var(--dsw-radius-sm);font:inherit;color:var(--dsw-alias-label-secondary);cursor:pointer;background:0 0;border:0;align-self:flex-start;align-items:center;gap:4px;padding:2px 4px;font-size:13px;line-height:20px;display:inline-flex}.dshm_Lv_I3G_disclosure:hover{color:var(--dsw-alias-label-primary)}.dshm_Lv_I3G_sectionToggle:focus-visible,.dshm_Lv_I3G_disclosure:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}.dshm_Lv_I3G_chevron{transition:transform .16s;transform:rotate(-90deg)}.dshm_Lv_I3G_sectionToggle[aria-expanded=true] .dshm_Lv_I3G_chevron,.dshm_Lv_I3G_disclosure[aria-expanded=true] .dshm_Lv_I3G_chevron{transform:none}@media (prefers-reduced-motion:reduce){.dshm_Lv_I3G_chevron{transition:none}}@container (width<=480px){.dshm_Lv_I3G_row:not(.dshm_Lv_I3G_compact){grid-template-columns:minmax(0,1fr)}.dshm_Lv_I3G_row:not(.dshm_Lv_I3G_compact) .dshm_Lv_I3G_control{justify-content:flex-start}.dshm_Lv_I3G_selectWrap,.dshm_Lv_I3G_select{width:100%}.dshm_Lv_I3G_note,.dshm_Lv_I3G_error{text-align:start}}" },
		"src/client/components/Storage.module.css": { text: () => ".dshm_5AHG4a_path{min-width:0;max-width:100%;display:flex}.dshm_5AHG4a_value{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}.dshm_5AHG4a_usage{flex-direction:column;gap:8px;padding:14px 0 10px;display:flex}.dshm_5AHG4a_tiles{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 16px;display:grid}.dshm_5AHG4a_tile{flex-direction:column;gap:2px;min-width:0;display:flex}.dshm_5AHG4a_tileLabel,.dshm_5AHG4a_tileMeta{white-space:nowrap;text-overflow:ellipsis;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;overflow:hidden}.dshm_5AHG4a_tileValue{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);font-size:15px;font-weight:500;line-height:22px}.dshm_5AHG4a_usageFoot{justify-content:space-between;align-items:center;gap:8px;display:flex}.dshm_5AHG4a_foot{min-width:0;color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px;line-height:18px}.dshm_5AHG4a_error{color:var(--dsw-alias-state-error-primary);margin:0;padding:10px 0;font-size:12px;line-height:18px}.dshm_5AHG4a_quarantine{flex-direction:column;align-items:flex-start;gap:8px;padding:12px 0;display:flex}.dshm_5AHG4a_entries{flex-direction:column;align-self:stretch;gap:6px;margin:0;padding:0 0 0 22px;list-style:none;display:flex}.dshm_5AHG4a_entry{flex-wrap:wrap;align-items:center;gap:4px 12px;display:flex}.dshm_5AHG4a_entryMeta{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}.dshm_5AHG4a_dialogBody{color:var(--dsw-alias-label-primary);margin:0;font-size:14px;line-height:22px}.dshm_5AHG4a_dialogNote{color:var(--dsw-alias-label-secondary);margin:4px 0 0;font-size:13px;line-height:20px}.dshm_5AHG4a_dialogFooter{justify-content:flex-end;gap:8px;display:flex}@container (width<=480px){.dshm_5AHG4a_tiles{grid-template-columns:minmax(0,1fr)}.dshm_5AHG4a_tile{flex-direction:row;align-items:baseline;gap:8px}.dshm_5AHG4a_tileLabel{flex:1}}" },
		"src/client/SettingsPage.module.css": { text: () => ".dshm_zsN88G_page{flex-direction:column;gap:20px;width:100%;min-width:0;display:flex}.dshm_zsN88G_panel{flex-direction:column;gap:24px;display:flex}.dshm_zsN88G_panel[hidden]{display:none}.dshm_zsN88G_notice{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;display:flex}.dshm_zsN88G_noticeText{color:var(--dsw-alias-label-secondary);margin:0;font-size:13px;line-height:20px}" }
	} })
});

//# sourceMappingURL=client.js.map