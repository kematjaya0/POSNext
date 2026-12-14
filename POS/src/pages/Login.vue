<template>
	<div class="login-page">
		<div class="login-card">
			<header class="login-head">
				<img
					class="login-logo"
					:src="LOGO_SRC"
					alt=""
					width="72"
					height="72"
				/>
				<h1 class="login-title">NextPOS</h1>
				<p class="login-sub">{{ __("Masuk untuk mulai berjualan") }}</p>
			</header>

			<form
				class="login-form"
				:class="{ 'login-shake': shaking }"
				novalidate
				@submit.prevent="submit"
				@animationend="shaking = false"
			>
				<div class="login-field">
					<label class="login-label" for="login-user">{{ __("User ID / Email") }}</label>
					<input
						id="login-user"
						ref="userInput"
						v-model="loginForm.email"
						class="login-input"
						name="email"
						type="text"
						inputmode="email"
						autocomplete="username"
						autocapitalize="none"
						:autocorrect.attr="'off'"
						spellcheck="false"
						enterkeyhint="next"
						:disabled="session.login.loading"
						@keydown.enter.prevent="focusPassword"
					/>
				</div>

				<div class="login-field">
					<label class="login-label" for="login-pass">{{ __("Password") }}</label>
					<div class="login-pass-wrap">
						<input
							id="login-pass"
							ref="passInput"
							v-model="loginForm.password"
							class="login-input login-input-pass"
							name="password"
							:type="showPassword ? 'text' : 'password'"
							autocomplete="current-password"
							autocapitalize="none"
							:autocorrect.attr="'off'"
							spellcheck="false"
							enterkeyhint="go"
							:disabled="session.login.loading"
						/>
						<button
							type="button"
							class="login-eye"
							data-test="toggle-password"
							:aria-label="showPassword ? __('Hide password') : __('Show password')"
							:aria-pressed="showPassword"
							:disabled="session.login.loading"
							@click="showPassword = !showPassword"
						>
							<FeatherIcon
								:name="showPassword ? 'eye-off' : 'eye'"
								class="h-5 w-5"
								:stroke-width="2"
							/>
						</button>
					</div>
				</div>

				<div v-if="offlineMessage" class="login-error" role="alert" data-test="login-offline">
					<p>{{ offlineMessage }}</p>
				</div>
				<div v-else-if="session.login.error" class="login-error" role="alert" data-test="login-error">
					<strong>{{ __("Login Failed") }}</strong>
					<p>{{ (session.login.error.messages || []).join("\n") }}</p>
				</div>

				<button
					type="submit"
					class="login-btn"
					data-test="login-submit"
					:disabled="session.login.loading"
					:aria-busy="session.login.loading"
				>
					<MobileSpinner v-if="session.login.loading" />
					<span>{{ session.login.loading ? __("Signing in...") : __("Masuk") }}</span>
				</button>
			</form>
		</div>

		<!-- Shift Opening Dialog -->
		<ShiftOpeningDialog
			v-model="showShiftDialog"
			@shift-opened="handleShiftOpened"
			@dialog-closed="handleDialogClosed"
		/>
	</div>
</template>

<script setup>
import { FeatherIcon } from "frappe-ui";
import { nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import MobileSpinner from "../components/mobile/MobileSpinner.vue";
import ShiftOpeningDialog from "../components/ShiftOpeningDialog.vue";
import { session } from "../data/session";
import { useSessionLock } from "../composables/useSessionLock";
import { canVibrate } from "../composables/useHaptics";
import { cleanupUserSession } from "../utils/sessionCleanup";
import { ensureCSRFToken } from "../utils/csrf";
import { offlineWorker } from "../utils/offline/workerClient";
import { logger } from "@/utils/logger";

// Served by Frappe from the built assets, so it is not a bundled import
const LOGO_SRC = "/assets/pos_next/pos/icon-192.png";

const log = logger.create("Login");

const router = useRouter();
const { cachePasswordHashFromLogin } = useSessionLock();

const loginForm = reactive({
	email: "",
	password: "",
});

const showShiftDialog = ref(false);
const showPassword = ref(false);
const userInput = ref(null);
const passInput = ref(null);
const shaking = ref(false);
const offlineMessage = ref("");

function focusPassword() {
	passInput.value?.focus();
}

// Gentle shake of the form (transform only, off with reduced motion in CSS) and, on a
// phone, one short buzz. The login page has no phone layout class, so check the width.
async function signalFailure() {
	shaking.value = false;
	await nextTick();
	shaking.value = true;
	if (
		canVibrate() &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(max-width: 767px)").matches
	) {
		try {
			navigator.vibrate(30);
		} catch {
			// vibrate is only a hint
		}
	}
}

function clearOffline() {
	offlineMessage.value = "";
}
window.addEventListener("online", clearOffline);
onBeforeUnmount(() => window.removeEventListener("online", clearOffline));

// Reset state when login page mounts
onMounted(async () => {
	// Clear login form
	loginForm.email = "";
	loginForm.password = "";
	showPassword.value = false;

	// Clear any login errors
	if (session.login.error) {
		session.login.reset();
	}

	// Only clear state if user is NOT logged in
	// If user is already logged in (e.g., after successful login), don't clear their session
	if (!session.isLoggedIn) {
		showShiftDialog.value = false;
		await cleanupUserSession();
	}
});

function submit() {
	if (!loginForm.email || !loginForm.password) {
		return;
	}

	if (typeof navigator !== "undefined" && navigator.onLine === false) {
		offlineMessage.value = __("Tidak ada internet. Periksa sinyal lalu coba lagi.");
		signalFailure();
		return;
	}
	offlineMessage.value = "";

	session.login.submit({
		email: loginForm.email.trim(),
		password: loginForm.password,
	});
}

// Watch for successful login
watch(
	() => session.isLoggedIn,
	async (isLoggedIn) => {
		if (isLoggedIn) {
			// Initialize CSRF token after successful login
			try {
				log.info("User logged in, initializing CSRF token...");
				await ensureCSRFToken();

				// Sync CSRF token to worker for background API calls
				if (window.csrf_token) {
					await offlineWorker.setCSRFToken(window.csrf_token);
				}
			} catch (error) {
				log.error("Failed to initialize CSRF token after login:", error);
			}

			// Cache password hash for offline session unlock
			await cachePasswordHashFromLogin(loginForm.password);

			// Show shift opening dialog after successful login
			showShiftDialog.value = true;
		}
	}
);

// Watch for dialog being closed via X button (v-model update)
// When user closes dialog without action, navigate to POSSale
watch(showShiftDialog, (isOpen, wasOpen) => {
	// Only navigate if dialog was open and is now closed, and user is logged in
	if (wasOpen === true && isOpen === false && session.isLoggedIn) {
		router.push({ name: "POSSale" });
	}
});

function handleShiftOpened() {
	// Navigate to POS sale after shift is opened
	router.push({ name: "POSSale" });
}

function handleDialogClosed({ reason }) {
	// Navigate to /pos when dialog is cancelled or resumed
	// "cancelled" means user closed dialog without action
	// "resumed" means user chose to resume existing shift
	// In both cases, navigate to POSSale (existing shift will be active)
	if (reason === "cancelled" || reason === "resumed") {
		router.push({ name: "POSSale" });
	}
}

// Wrong password: shake, buzz and put the cursor back in the password field
watch(
	() => session.login.error,
	async (error) => {
		if (!error) return;
		await signalFailure();
		await nextTick();
		passInput.value?.focus();
	}
);

// Clear error when user starts typing
watch([() => loginForm.email, () => loginForm.password], () => {
	offlineMessage.value = "";
	if (session.login.error) {
		session.login.reset();
	}
});
</script>

<style scoped>
.login-page {
	min-height: 100vh;
	min-height: 100dvh;
	display: flex;
	flex-direction: column;
	background: #fff;
	color: #36414c;
	padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
		env(safe-area-inset-left);
	overflow-x: hidden;
}
.login-card {
	width: 100%;
	max-width: 400px;
	margin: auto;
	padding: 24px 20px;
	box-sizing: border-box;
}
.login-head {
	text-align: center;
	margin-bottom: 28px;
}
.login-logo {
	width: 72px;
	height: 72px;
	border-radius: 18px;
	display: block;
	margin: 0 auto 12px;
}
.login-title {
	font-size: 24px;
	line-height: 30px;
	font-weight: 700;
	margin: 0;
}
.login-sub {
	margin: 4px 0 0;
	font-size: 15px;
	color: #5f6b78;
}
.login-field {
	margin-bottom: 16px;
}
.login-label {
	display: block;
	margin-bottom: 6px;
	font-size: 14px;
	font-weight: 500;
	color: #36414c;
}
.login-input {
	display: block;
	width: 100%;
	box-sizing: border-box;
	min-height: 48px;
	padding: 10px 14px;
	font-size: 16px;
	color: #36414c;
	background: #fff;
	border: 1px solid #c9ced6;
	border-radius: 12px;
	outline: none;
	transition: border-color 100ms, box-shadow 100ms;
}
.login-input:focus {
	border-color: #dc4c31;
	box-shadow: 0 0 0 3px rgba(220, 76, 49, 0.25);
}
.login-input:disabled {
	background: #f5f6f8;
	color: #5f6b78;
}
.login-pass-wrap {
	position: relative;
}
.login-input-pass {
	padding-right: 52px;
}
.login-eye {
	position: absolute;
	top: 2px;
	right: 2px;
	width: 44px;
	height: 44px;
	display: flex;
	align-items: center;
	justify-content: center;
	color: #5f6b78;
	background: transparent;
	border: 0;
	border-radius: 10px;
	-webkit-tap-highlight-color: transparent;
}
.login-eye:focus-visible {
	outline: 2px solid #dc4c31;
}
.login-error {
	margin-bottom: 16px;
	padding: 12px 14px;
	font-size: 14px;
	color: #8a2a18;
	background: #fdf0ed;
	border: 1px solid #f1c6bd;
	border-radius: 12px;
}
.login-error p {
	margin: 0;
	white-space: pre-line;
}
.login-error strong {
	display: block;
	margin-bottom: 2px;
}
.login-btn {
	width: 100%;
	min-height: 48px;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	font-size: 16px;
	font-weight: 600;
	color: #fff;
	background: #b83a23;
	border: 0;
	border-radius: 12px;
	-webkit-tap-highlight-color: transparent;
	transition: transform 100ms ease-out, opacity 100ms ease-out;
}
.login-btn:not(:disabled):active {
	transform: scale(0.98);
	opacity: 0.9;
}
.login-btn:disabled {
	opacity: 0.7;
}
.login-btn:focus-visible {
	outline: 3px solid rgba(220, 76, 49, 0.4);
	outline-offset: 2px;
}
.login-shake {
	animation: login-shake 360ms ease-in-out;
}
@keyframes login-shake {
	0%,
	100% {
		transform: translateX(0);
	}
	20% {
		transform: translateX(-8px);
	}
	40% {
		transform: translateX(7px);
	}
	60% {
		transform: translateX(-5px);
	}
	80% {
		transform: translateX(3px);
	}
}

/* Wide screens: a centred card on a light grey page */
@media (min-width: 640px) {
	.login-page {
		background: #f5f6f8;
	}
	.login-card {
		background: #fff;
		border-radius: 16px;
		box-shadow: 0 1px 3px rgba(54, 65, 76, 0.08), 0 8px 24px rgba(54, 65, 76, 0.08);
		padding: 32px 28px;
	}
}
/* Keyboard open on a short phone screen: tighten the header so the button stays in view */
@media (max-height: 520px) {
	.login-card {
		padding-top: 12px;
		padding-bottom: 12px;
	}
	.login-head {
		margin-bottom: 12px;
	}
	.login-logo {
		width: 40px;
		height: 40px;
		border-radius: 10px;
		margin-bottom: 6px;
	}
	.login-title {
		font-size: 18px;
		line-height: 22px;
	}
	.login-sub {
		display: none;
	}
	.login-field {
		margin-bottom: 10px;
	}
}
@media (prefers-reduced-motion: reduce) {
	.login-shake {
		animation: none;
	}
	.login-btn,
	.login-input {
		transition: none;
	}
	.login-btn:not(:disabled):active {
		transform: none;
	}
}
</style>
