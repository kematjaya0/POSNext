<template>
	<Dialog v-model="show" :options="{ title: __('Ganti Password'), size: 'md' }" :dismissable="!saving">
		<template #body-content>
			<form id="pos-change-password" class="space-y-4" data-test="change-password-form" @submit.prevent="save">
				<p class="text-sm text-gray-600">{{ __("Ubah password akun yang sedang login.") }}</p>
				<p v-if="offline" role="status" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
					{{ __("Sambungkan ke internet untuk mengganti password.") }}
				</p>
				<label class="block space-y-1.5">
					<span class="text-sm font-medium text-gray-700">{{ __("Password lama") }}</span>
					<input v-model="oldPassword" name="old_password" :type="showPasswords ? 'text' : 'password'"
						autocomplete="current-password" required :disabled="saving || offline"
						class="min-h-11 w-full rounded-lg border border-gray-300 px-3 py-2 text-base disabled:bg-gray-50" />
				</label>
				<label class="block space-y-1.5">
					<span class="text-sm font-medium text-gray-700">{{ __("Password baru") }}</span>
					<input v-model="newPassword" name="new_password" :type="showPasswords ? 'text' : 'password'"
						autocomplete="new-password" required :disabled="saving || offline"
						class="min-h-11 w-full rounded-lg border border-gray-300 px-3 py-2 text-base disabled:bg-gray-50" />
				</label>
				<label class="block space-y-1.5">
					<span class="text-sm font-medium text-gray-700">{{ __("Ulangi password baru") }}</span>
					<input v-model="repeatPassword" name="repeat_password" :type="showPasswords ? 'text' : 'password'"
						autocomplete="new-password" required :disabled="saving || offline"
						class="min-h-11 w-full rounded-lg border border-gray-300 px-3 py-2 text-base disabled:bg-gray-50" />
				</label>
				<label class="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-gray-600">
					<input v-model="showPasswords" type="checkbox" :disabled="saving || offline" />
					{{ __("Tampilkan password") }}
				</label>
				<p v-if="error" role="alert" class="whitespace-pre-line rounded-lg bg-red-50 p-3 text-sm text-red-700">{{ error }}</p>
			</form>
		</template>
		<template #actions>
			<div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
				<button type="button" :disabled="saving" class="min-h-11 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 disabled:opacity-50" @click="show = false">
					{{ __("Batal") }}
				</button>
				<button type="submit" form="pos-change-password" :disabled="saving || offline" class="min-h-11 rounded-lg bg-[#DC4C31] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
					{{ saving ? __("Menyimpan…") : __("Simpan password") }}
				</button>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import { computed, onUnmounted, ref, watch } from "vue";
import { Dialog } from "frappe-ui";
import { call } from "@/utils/apiWrapper";
import { useToast } from "@/composables/useToast";
import { useSessionLock } from "@/composables/useSessionLock";

const props = defineProps({ modelValue: Boolean, offline: Boolean });
const emit = defineEmits(["update:modelValue"]);
const saving = ref(false);
const show = computed({
	get: () => props.modelValue,
	set: (value) => { if (!saving.value) emit("update:modelValue", value); },
});
const oldPassword = ref("");
const newPassword = ref("");
const repeatPassword = ref("");
const showPasswords = ref(false);
const error = ref("");
const { showSuccess } = useToast();
const { clearCachedPasswordHash, cachePasswordHashFromLogin } = useSessionLock();

function reset() {
	oldPassword.value = "";
	newPassword.value = "";
	repeatPassword.value = "";
	showPasswords.value = false;
	error.value = "";
}

watch(() => props.modelValue, reset);
onUnmounted(reset);

async function save() {
	if (saving.value || !props.modelValue) return;
	error.value = "";
	if (props.offline) {
		error.value = __("Sambungkan ke internet untuk mengganti password.");
		return;
	}
	if (!oldPassword.value || !newPassword.value || !repeatPassword.value) {
		error.value = __("Isi password lama, password baru, dan ulangi password baru.");
		return;
	}
	if (newPassword.value !== repeatPassword.value) {
		error.value = __("Ulangi password baru belum sama.");
		return;
	}
	if (oldPassword.value === newPassword.value) {
		error.value = __("Password baru harus berbeda dari password lama.");
		return;
	}
	saving.value = true;
	try {
		await call("nextend.absensi.api.change_password", {
			old_password: oldPassword.value,
			new_password: newPassword.value,
		});
		// Hapus verifier lama dulu agar password lama tidak lagi membuka POS offline.
		clearCachedPasswordHash();
		try {
			await cachePasswordHashFromLogin(newPassword.value);
		} catch {
			// Password server sudah berubah; unlock online akan mengisi cache lagi.
		}
		reset();
		emit("update:modelValue", false);
		showSuccess(__("Password berhasil diganti. Anda tetap login di perangkat ini."));
	} catch (e) {
		error.value = e?.messages?.[0] || e?.message || __("Password gagal diganti. Silakan coba lagi.");
	} finally {
		saving.value = false;
	}
}
</script>
