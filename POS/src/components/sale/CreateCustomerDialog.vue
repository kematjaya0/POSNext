<template>
	<Dialog
		v-model="show"
		:options="{
			title: isEditMode ? __('Edit Customer') : __('Create New Customer'),
			size: 'md',
		}"
	>
		<template #body-content>
			<div class="flex flex-col gap-6">
				<!-- Mobile Number (kunci pencarian & pendaftaran) -->
				<div>
					<label class="block text-start text-sm font-medium text-gray-700 mb-2">
						{{ __("Mobile Number") }} <span class="text-red-500">*</span>
					</label>
					<input
						v-model="phoneNumber"
						type="tel"
						inputmode="numeric"
						placeholder="0812 3456 7890"
						class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-start"
						required
					/>

					<!-- Status nomor: langsung kelihatan customer mana pemiliknya -->
					<div v-if="cekStatus === 'checking'" class="mt-2 text-xs text-gray-500">
						{{ __("Checking number...") }}
					</div>
					<div
						v-else-if="cekStatus === 'taken' && cekCustomer && !cekCustomer.disabled"
						class="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 flex flex-col gap-2 items-start"
					>
						<p class="text-sm text-amber-900">
							{{
								__(
									"This number is already registered to {0} ({1}).",
									[cekCustomer.customer_name, cekCustomer.name]
								)
							}}
						</p>
						<Button variant="solid" size="sm" @click="useExistingCustomer">
							{{ __("Use this customer") }}
						</Button>
					</div>
					<div
						v-else-if="cekStatus === 'taken' && cekCustomer"
						class="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
					>
						{{
							__(
								"This number belongs to {0} ({1}), who is inactive. Ask the Head of Store to reactivate them.",
								[cekCustomer.customer_name, cekCustomer.name]
							)
						}}
					</div>
					<div v-else-if="cekStatus === 'free'" class="mt-2 text-xs text-green-700">
						{{ __("Number not registered yet") }}
					</div>
					<div v-else-if="cekStatus === 'error'" class="mt-2 text-xs text-gray-500">
						{{
							__(
								"Could not check the number now. It will be checked again when you save."
							)
						}}
					</div>
				</div>

				<!-- Customer Name (Required) -->
				<div v-if="!miraayaCustomerSync">
					<label class="block text-start text-sm font-medium text-gray-700 mb-2">
						{{ __("Customer Name") }} <span class="text-red-500">*</span>
					</label>
					<Input
						v-model="customerData.customer_name"
						type="text"
						:placeholder="__('Enter customer name')"
						required
					/>
				</div>

				<template v-else>
					<div class="grid grid-cols-2 gap-4">
						<div>
							<label class="block text-start text-sm font-medium text-gray-700 mb-2">
								{{ __("First Name") }} <span class="text-red-500">*</span>
							</label>
							<Input
								v-model="customerData.custom_first_name"
								type="text"
								:placeholder="__('First name')"
								required
							/>
						</div>
						<div>
							<label class="block text-start text-sm font-medium text-gray-700 mb-2">
								{{ __("Last Name") }} <span class="text-red-500">*</span>
							</label>
							<Input
								v-model="customerData.custom_last_name"
								type="text"
								:placeholder="__('Last name')"
								required
							/>
						</div>
					</div>
					<div>
						<label class="block text-start text-sm font-medium text-gray-700 mb-2">
							{{ __("Customer Name") }}
						</label>
						<Input
							:model-value="computedCustomerName"
							type="text"
							disabled
							:placeholder="__('Auto-generated from first and last name')"
						/>
					</div>
				</template>

				<!-- Customer Group -->
				<div>
					<label class="block text-start text-sm font-medium text-gray-700 mb-2">
						{{ __("Customer Group") }}
					</label>
					<select
						v-model="customerData.customer_group"
						class="w-full px-8 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
					>
						<option value="">{{ __("Select Customer Group") }}</option>
						<option v-for="group in customerGroups" :key="group" :value="group">
							{{ group }}
						</option>
					</select>
				</div>

				<fieldset class="rounded-lg border border-gray-200 p-3 text-sm" :disabled="savingIdentity">
					<legend class="px-1 font-medium text-gray-700">Identitas customer (opsional)</legend>
					<p v-if="identityPending">Memeriksa kelengkapan…</p>
					<p v-else-if="identityError" class="text-gray-600">
						Status identitas belum tersedia.
						<button type="button" class="underline" @click="loadIdentity">Coba lagi</button>
					</p>
					<div v-else class="flex flex-col gap-3">
						<label class="flex flex-col gap-1">
							NIK
							<span v-if="stored.nik" class="text-green-700">Sudah tersimpan</span>
							<input v-else v-model="nik" type="text" inputmode="numeric" autocomplete="off"
								placeholder="16 digit angka" class="rounded-lg border border-gray-300 px-3 py-2" />
						</label>
						<div>
							<div class="mb-1">Foto KTP</div>
							<span v-if="stored.photo" class="text-green-700">Sudah tersimpan</span>
							<template v-else>
								<label class="cursor-pointer inline-flex rounded-lg border border-gray-300 px-3 py-2 focus-within:ring-2">
									{{ photo ? "Ganti foto" : "Pilih foto" }}
									<input type="file" class="sr-only" accept="image/jpeg,image/png,image/webp"
										aria-label="Foto KTP" @change="pickPhoto" />
								</label>
								<button v-if="photo" class="ml-3 text-red-600" type="button" @click="photo = null">Hapus pilihan</button>
								<p class="mt-1 text-xs text-gray-600 break-all">{{ photo?.name || "JPG, PNG, atau WebP hingga 5 MB. Disimpan secara privat." }}</p>
							</template>
						</div>
					</div>
				</fieldset>

				<!-- Data tambahan: dilipat supaya form utama tidak ramai untuk SPG -->
				<div class="rounded-lg border border-gray-200">
					<button
						type="button"
						class="w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 rounded-lg"
						@click="showExtra = !showExtra"
					>
						<span>{{ __("Additional data (optional)") }}</span>
						<svg
							class="w-4 h-4 text-gray-400 transition-transform"
							:class="{ 'rotate-180': showExtra }"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M19 9l-7 7-7-7"
							/>
						</svg>
					</button>

					<div v-if="showExtra" class="px-3 pb-3 pt-3 border-t border-gray-100 flex flex-col gap-4">
						<!-- Email (optional; Magento sync uses a default if blank) -->
						<div>
							<label class="block text-start text-sm font-medium text-gray-700 mb-2">
								{{ __("Email") }}
							</label>
							<Input
								v-model="customerData.email_id"
								type="email"
								:placeholder="__('Enter email address (optional)')"
							/>
						</div>

						<!-- Faktur Pajak (nextend): optional, new customers only -->
						<div
							v-if="!isEditMode && !hideFaktur"
							class="rounded-lg border border-gray-200 bg-gray-50 p-3 flex flex-col gap-2"
						>
							<p class="text-start text-sm font-medium text-gray-700">
								{{ __("Faktur Pajak (opsional)") }}
							</p>
							<p class="text-start text-xs text-gray-500">
								{{
									__(
										"Isi bila customer minta faktur pajak. Bisa dilengkapi nanti saat pembayaran."
									)
								}}
							</p>
							<Input
								v-model="customerData.faktur_npwp"
								type="text"
								inputmode="numeric"
								:placeholder="__('NPWP / NIK (16 digit)')"
							/>
							<Input
								v-model="customerData.faktur_alamat"
								type="text"
								:placeholder="__('Alamat di faktur')"
							/>
							<Input
								v-model="customerData.faktur_email"
								type="email"
								:placeholder="__('Email faktur (kosong = Email di atas)')"
							/>
						</div>
					</div>
				</div>
			</div>
		</template>

		<template #actions>
			<div class="flex flex-col gap-2">
				<!-- Permission Warning -->
				<div
					v-if="!hasPermission"
					class="px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg"
				>
					<div class="flex items-start gap-2">
						<svg
							class="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5"
							fill="currentColor"
							viewBox="0 0 20 20"
						>
							<path
								fill-rule="evenodd"
								d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
								clip-rule="evenodd"
							/>
						</svg>
						<div class="flex-1">
							<p class="text-sm font-medium text-amber-900">
								{{ __("Permission Required") }}
							</p>
							<p class="text-xs text-amber-700 mt-0.5">
								{{
									__(
										"You don't have permission to create customers. Contact your administrator."
									)
								}}
							</p>
						</div>
					</div>
				</div>

				<div class="flex gap-2">
					<Button
						variant="solid"
						@click="handleCreate"
						:loading="
							savingIdentity ||
							createCustomerResource.loading ||
							updateCustomerResource.loading ||
							checkingPermission
						"
						:disabled="!canSubmitCustomer || savingIdentity"
					>
						{{ isEditMode ? __("Save Changes") : __("Create Customer") }}
					</Button>
					<Button variant="subtle" :disabled="savingIdentity" @click="show = false">
						{{ __("Cancel") }}
					</Button>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
/**
 * CreateCustomerDialog - Quick customer creation from POS
 *
 * Alur (keputusan client 2026-12-08): SPG mengetik No HP dulu. Begitu nomornya
 * lengkap, form memeriksa lewat nextend.cicilan.cari_customer_hp - kalau sudah
 * terdaftar langsung muncul nama pemiliknya dan tombol [Pakai customer ini].
 * Nomor selalu disimpan bentuk baku 08xx tanpa kode negara.
 *
 * Features:
 * - Cek nomor ganda saat mengetik (debounce) + tombol pakai customer lama
 * - Default customer group / territory dari Selling Settings
 * - Permission checking before allowing creation
 */

import { usePOSPermissions } from "@/composables/usePermissions";
import { useToast } from "@/composables/useToast";
import { usePOSSettingsStore } from "@/stores/posSettings";
import { usePOSShiftStore } from "@/stores/posShift";
import { ensureCSRFToken } from "@/utils/csrf";
import { parseError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import { normalizeMobile } from "@/utils/mobileNo";
import { Button, Dialog, Input, call, createResource } from "frappe-ui";
import { computed, ref, watch } from "vue";

const log = logger.create("CreateCustomerDialog");

// =============================================================================
// Composables & Stores
// =============================================================================

const posSettingsStore = usePOSSettingsStore();
const shiftStore = usePOSShiftStore();
const { canCreateCustomer, canEditCustomer } = usePOSPermissions();
const { showSuccess, showError } = useToast();

// =============================================================================
// Props & Emits
// =============================================================================

const props = defineProps({
	modelValue: Boolean,
	posProfile: String,
	initialName: String,
	customer: Object, // Customer object for edit mode
	hideFaktur: Boolean,
});

const emit = defineEmits(["update:modelValue", "customer-created", "customer-updated"]);

// =============================================================================
// State
// =============================================================================

const hasPermission = ref(true);
const checkingPermission = ref(false);
/** Nomor apa adanya yang diketik pengguna; bentuk bakunya ada di mobileBaku */
const phoneNumber = ref("");
const showExtra = ref(false);
const nik = ref("");
const photo = ref(null);
const stored = ref({});
const identityPending = ref(false);
const identityError = ref(false);
const savingIdentity = ref(false);
let identityRequest = 0;

function pickPhoto(event) {
	const file = event.target.files[0];
	event.target.value = "";
	if (!file) return;
	if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
		return showError("Pilih foto JPG, PNG, atau WebP hingga 5 MB.");
	}
	photo.value = file;
}

async function loadIdentity() {
	const request = ++identityRequest;
	nik.value = "";
	photo.value = null;
	stored.value = {};
	identityError.value = false;
	identityPending.value = false;
	if (!props.modelValue || !props.customer?.name) return;
	identityPending.value = true;
	try {
		const result = await call("nextend.pos_customer_identity.status", { customer: props.customer.name });
		if (request === identityRequest) stored.value = result;
	} catch {
		if (request === identityRequest) identityError.value = true;
	} finally {
		if (request === identityRequest) identityPending.value = false;
	}
}

watch(() => [props.modelValue, props.customer?.name], loadIdentity, { immediate: true });


/** "", "checking", "free", "taken", "error" */
const cekStatus = ref("");
const cekCustomer = ref(null);
let cekTimer = null;
/** Nomor urut permintaan cek; jawaban dari nomor yang sudah berubah dibuang */
let cekToken = 0;

const customerGroups = ref([]);
const territories = ref([]);

const customerData = ref({
	customer_name: "",
	mobile_no: "",
	email_id: "",
	customer_group: "",
	territory: "",
	custom_first_name: "",
	custom_last_name: "",
	// nextend Faktur Pajak (optional): saved through nextend.tax_portal.lengkapi_data_faktur
	faktur_npwp: "",
	faktur_alamat: "",
	faktur_email: "",
});

// =============================================================================
// Computed
// =============================================================================

const show = computed({
	get: () => props.modelValue,
	set: (val) => { if (!savingIdentity.value) emit("update:modelValue", val); },
});

const isEditMode = computed(() => !!props.customer?.name);
const isGeneralCustomer = computed(() => isEditMode.value && props.customer.name === shiftStore.profileCustomer);

const miraayaCustomerSync = computed(() => posSettingsStore.miraayaInstalled);

const computedCustomerName = computed(() => {
	const first = (customerData.value.custom_first_name || "").trim();
	const last = (customerData.value.custom_last_name || "").trim();
	return [first, last].filter(Boolean).join(" ");
});

const hasValidCustomerName = computed(() => {
	if (miraayaCustomerSync.value) {
		return Boolean(computedCustomerName.value);
	}
	return Boolean((customerData.value.customer_name || "").trim());
});

/** Nomor bentuk baku (08xx) dari apa yang diketik - dipakai untuk cek & kirim */
const mobileBaku = computed(() => normalizeMobile(phoneNumber.value));

/** Nomor lama milik customer yang sedang diedit; tidak perlu dicek ulang */
const mobileAwal = computed(() => normalizeMobile(props.customer?.mobile_no || ""));

/** Nomor yang boleh disimpan: terisi, dan minimal 10 angka kecuali tidak diubah */
const nomorSah = computed(() => {
	const nomor = mobileBaku.value;
	if (!nomor) return false;
	if (isEditMode.value && nomor === mobileAwal.value) return true;
	return nomor.length >= 10;
});

const canSubmitCustomer = computed(
	() =>
		hasValidCustomerName.value &&
		nomorSah.value &&
		hasPermission.value &&
		!isGeneralCustomer.value &&
		cekStatus.value !== "taken"
);

// =============================================================================
// Cek nomor HP
// =============================================================================

async function periksaNomor(nomor) {
	const token = ++cekToken;
	try {
		const hasil = await call("nextend.cicilan.cari_customer_hp", {
			mobile_no: nomor,
			kecuali: isEditMode.value ? props.customer.name : "",
		});
		if (token !== cekToken) return; // nomornya sudah berubah saat jawaban datang
		cekCustomer.value = hasil?.customer || null;
		cekStatus.value = hasil?.customer ? "taken" : "free";
	} catch (error) {
		if (token !== cekToken) return;
		log.error("Gagal memeriksa nomor HP", error);
		cekCustomer.value = null;
		// Tidak memblok: server (validate_customer) tetap jadi penjaga terakhir.
		cekStatus.value = "error";
	}
}

function useExistingCustomer() {
	if (!cekCustomer.value) return;
	emit("customer-created", { ...cekCustomer.value, _existing: true });
	show.value = false;
}

// =============================================================================
// API Resources
// =============================================================================

const hasFakturData = () =>
	Boolean(
		(customerData.value.faktur_npwp || "").trim() ||
			(customerData.value.faktur_alamat || "").trim() ||
			(customerData.value.faktur_email || "").trim()
	);

// The customer exists by now: a failure here only means the data is asked again at payment.
const saveFakturData = async (customer) => {
	if (!hasFakturData()) return;
	try {
		await call("nextend.tax_portal.lengkapi_data_faktur", {
			customer: customer.name,
			npwp: customerData.value.faktur_npwp,
			alamat: customerData.value.faktur_alamat,
			email: customerData.value.faktur_email || customerData.value.email_id,
		});
	} catch (error) {
		log.error("Error saving faktur data", error);
		showError(
			__("Customer dibuat, tetapi data faktur pajak belum tersimpan: {0}", [
				parseError(error).message,
			])
		);
	}
};

const createParams = () => ({
	customer_name: miraayaCustomerSync.value
		? computedCustomerName.value
		: customerData.value.customer_name,
	mobile_no: mobileBaku.value,
	email_id: customerData.value.email_id || "",
	customer_group: customerData.value.customer_group || "",
	territory: customerData.value.territory || "",
	custom_first_name: customerData.value.custom_first_name || "",
	custom_last_name: customerData.value.custom_last_name || "",
	custom_is_publish: 1,
	pos_profile: props.posProfile,
});
const createSuccess = async (data) => {
	showSuccess(__("Customer {0} created successfully", [data.customer_name]));
	await saveFakturData(data);
	delete data.nextend_nik;
	delete data.nextend_foto_ktp;
	emit("customer-created", data);
	show.value = false;
};

const createCustomerResource = createResource({
	url: "pos_next.api.customers.create_customer",
	makeParams: createParams,
	onSuccess: createSuccess,
	onError: (error) => {
		log.error("Error creating customer", error);
		showError(parseError(error).message);
	},
});

const updateParams = () => ({
	name: props.customer?.name,
	fieldname: {
		customer_name: customerData.value.customer_name,
		customer_group: customerData.value.customer_group || "",
		territory: customerData.value.territory || "",
		mobile_no: mobileBaku.value,
		email_id: customerData.value.email_id || "",
	},
});
const updateSuccess = (data) => {
	showSuccess(__("Customer {0} updated successfully", [data.customer_name]));
	delete data.nextend_nik;
	delete data.nextend_foto_ktp;
	emit("customer-updated", data);
	show.value = false;
};

const updateCustomerResource = createResource({
	url: "nextend.pos_customer.update_customer",
	makeParams: updateParams,
	onSuccess: updateSuccess,
	onError: (error) => {
		log.error("Error updating customer", error);
		showError(parseError(error).message);
	},
});

const sellingSettingsResource = createResource({
	url: "frappe.client.get_value",
	makeParams: () => ({
		doctype: "Selling Settings",
		fieldname: ["customer_group", "territory"],
	}),
	auto: false,
	onError: (err) => log.error("Error loading Selling Settings", err),
});

function pickDefault(settingsValue, list, fallbackFn = null) {
	if (settingsValue && list.includes(settingsValue)) return settingsValue;
	if (fallbackFn) return fallbackFn(list) || list[0] || "";
	return list[0] || "";
}

/** Helper to create list fetch resources */
const createListResource = (doctype, onSuccess) =>
	createResource({
		url: "frappe.client.get_list",
		makeParams: () => ({
			doctype,
			fields: ["name"],
			filters: doctype === "Customer Group" ? { is_group: 0 } : {},
			limit_page_length: 500,
		}),
		auto: false,
		onSuccess: (data) => data?.length && onSuccess(data.map((d) => d.name)),
		onError: (err) => log.error(`Error loading ${doctype}`, err),
	});

const customerGroupsResource = createListResource("Customer Group", (names) => {
	customerGroups.value = names;
	// Default hanya diambil dari Pengaturan Penjualan; bila tidak terbaca
	// (izin SPG), biarkan kosong supaya server yang menentukan defaultnya.
	if (!customerData.value.customer_group && names.length > 0) {
		const settingsDefault = sellingSettingsResource.data?.customer_group;
		if (settingsDefault) {
			customerData.value.customer_group = pickDefault(settingsDefault, names);
		}
	}
});

// Wilayah tidak ditampilkan, tapi tetap diisi otomatis dari Selling Settings.
const territoriesResource = createListResource("Territory", (names) => {
	territories.value = names;
	if (!customerData.value.territory && names.length > 0) {
		const settingsDefault = sellingSettingsResource.data?.territory;
		if (settingsDefault) {
			customerData.value.territory = pickDefault(settingsDefault, names, (list) =>
				list.find((n) => n === "All Territories")
			);
		}
	}
});

// =============================================================================
// Dialog Lifecycle
// =============================================================================

/**
 * Isian awal dari kotak pencarian: teks berupa nomor masuk ke kolom No HP
 * (langsung dicek), selain itu ke Nama.
 */
function applyInitialName() {
	const teks = (props.initialName || "").trim();
	if (!teks) return;
	if (/^[\d\s+-]+$/.test(teks) && (teks.match(/\d/g) || []).length >= 4) {
		phoneNumber.value = teks;
	} else {
		customerData.value.customer_name = teks;
	}
}

const loadDialogData = async () => {
	// Nomor dari kotak pencarian dipasang lebih dulu: pemuatan resource di
	// bawah bersifat pelengkap (default grup/wilayah) dan bisa gagal — SPG
	// tidak punya izin baca Selling Settings, dan dulu kegagalan itu memutus
	// fungsi ini sehingga No HP tidak pernah terisi.
	if (!isEditMode.value) applyInitialName();

	try {
		await sellingSettingsResource.reload();
	} catch (error) {
		log.error("Gagal memuat Pengaturan Penjualan", error);
	}

	if (!isEditMode.value) {
		customerData.value.customer_group = "";
		customerData.value.territory = "";
	}

	try {
		await Promise.all([territoriesResource.reload(), customerGroupsResource.reload()]);
	} catch (error) {
		log.error("Gagal memuat wilayah/grup pelanggan", error);
	}
	checkPermissions();
};

const checkPermissions = async () => {
	checkingPermission.value = true;
	try {
		hasPermission.value = isEditMode.value ? await canEditCustomer() : await canCreateCustomer();
	} catch (err) {
		log.error("Permission check failed", err);
		hasPermission.value = false;
	} finally {
		checkingPermission.value = false;
	}
};

async function saveWithIdentity() {
	if (savingIdentity.value) return;
	const editing = isEditMode.value;
	const body = new FormData();
	body.set("payload", JSON.stringify(editing ? updateParams().fieldname : createParams()));
	if (editing) body.set("customer", props.customer.name);
	if (nik.value) body.set("nik", nik.value);
	if (photo.value) body.set("photo", photo.value);
	savingIdentity.value = true;
	try {
		if (!(await ensureCSRFToken())) throw new Error("Sesi belum siap. Coba lagi.");
		const response = await fetch("/api/method/nextend.pos_customer_identity.save", {
			method: "POST",
			headers: { Accept: "application/json", "X-Frappe-CSRF-Token": window.csrf_token },
			body,
		});
		const result = await response.json();
		if (!response.ok || !result.message) {
			const messages = JSON.parse(result._server_messages || "[]");
			throw new Error(messages.length ? JSON.parse(messages.at(-1)).message : "Customer belum tersimpan. Coba lagi.");
		}
		savingIdentity.value = false;
		await (editing ? updateSuccess : createSuccess)(result.message);
	} catch (error) {
		showError(error instanceof SyntaxError ? "Gagal menyimpan customer. Periksa koneksi." : error.message);
	} finally {
		savingIdentity.value = false;
	}
}

const handleCreate = async () => {
	if (isGeneralCustomer.value) {
		return showError(__("Customer Umum tidak bisa diedit dari POS. Hubungi admin untuk mengubahnya melalui master Customer."));
	}
	if (miraayaCustomerSync.value) {
		if (!customerData.value.custom_first_name?.trim()) {
			return showError(__("First Name is required"));
		}
		if (!customerData.value.custom_last_name?.trim()) {
			return showError(__("Last Name is required"));
		}
	} else if (!hasValidCustomerName.value) {
		return showError(__("Customer Name is required"));
	}
	if (!mobileBaku.value) {
		return showError(__("Mobile number is required"));
	}
	if (!nomorSah.value) {
		return showError(__("Mobile number must be at least 10 digits"));
	}
	if (cekStatus.value === "taken") {
		return showError(
			__(
				"This number is already registered to {0} ({1}).",
				[cekCustomer.value?.customer_name, cekCustomer.value?.name]
			)
		);
	}
	if (!isEditMode.value && hasFakturData()) {
		if (String(customerData.value.faktur_npwp || "").replace(/\D/g, "").length !== 16) {
			return showError(__("NPWP / NIK harus 16 digit"));
		}
		if (!(customerData.value.faktur_alamat || "").trim()) {
			return showError(__("Alamat faktur wajib diisi"));
		}
		if (!(customerData.value.faktur_email || customerData.value.email_id || "").trim()) {
			return showError(__("Email faktur wajib diisi"));
		}
	}
	if (nik.value && !/^\d{16}$/.test(nik.value)) return showError("NIK harus 16 digit angka.");
	if (nik.value || photo.value) return saveWithIdentity();
	if (isEditMode.value) {
		await updateCustomerResource.submit();
	} else {
		await createCustomerResource.submit();
	}
};

const resetForm = () => {
	const settings = sellingSettingsResource.data || {};
	Object.assign(customerData.value, {
		customer_name: "",
		mobile_no: "",
		email_id: "",
		customer_group: pickDefault(settings.customer_group, customerGroups.value),
		territory: pickDefault(settings.territory, territories.value, (list) =>
			list.find((n) => n === "All Territories")
		),
		custom_first_name: "",
		custom_last_name: "",
		faktur_npwp: "",
		faktur_alamat: "",
		faktur_email: "",
	});
	phoneNumber.value = "";
	showExtra.value = false;
	cekStatus.value = "";
	cekCustomer.value = null;
	cekToken++; // buang jawaban cek yang masih di jalan
	if (cekTimer) clearTimeout(cekTimer);
};

// =============================================================================
// Watchers
// =============================================================================

// Pre-fill form when customer prop changes (edit mode)
watch(
	() => props.modelValue ? props.customer : null,
	(customer) => {
		if (customer?.name) {
			customerData.value.customer_name = customer.customer_name || "";
			customerData.value.email_id = customer.email_id || "";
			customerData.value.customer_group =
				customer.customer_group || customerGroups.value[0] || "";
			customerData.value.territory =
				customer.territory ||
				territories.value.find((n) => n === "All Territories") ||
				territories.value[0] ||
				"";
			phoneNumber.value = customer.mobile_no || "";
		}
	},
	{ immediate: true }
);

// Cek nomor ganda begitu nomor baku berubah (debounce supaya tidak memanggil
// server tiap ketikan).
watch(
	mobileBaku,
	(nomor) => {
		if (cekTimer) clearTimeout(cekTimer);
		cekCustomer.value = null;

		if (isEditMode.value && nomor && nomor === mobileAwal.value) {
			cekToken++; // nomor customer ini sendiri: bukan ganda
			cekStatus.value = "";
			return;
		}
		if (nomor.length < 10) {
			cekToken++;
			cekStatus.value = "";
			return;
		}
		cekStatus.value = "checking";
		cekTimer = setTimeout(() => periksaNomor(nomor), 400);
	},
	{ immediate: true }
);

watch(
	() => props.modelValue,
	async (isOpen) => {
		isOpen ? await loadDialogData() : resetForm();
	}
);
</script>
