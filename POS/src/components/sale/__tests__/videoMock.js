// Kamera, MediaRecorder, dan unggahan XHR palsu untuk spec yang memakai VideoDokumentasi.
import { flushPromises } from "@vue/test-utils";
import { vi } from "vitest";

export function mockKamera({ galat = null, isi = "isi-video", tipe = ["video/mp4", "video/webm"] } = {}) {
	let nomorUrl = 0;
	const kamera = { tracks: [], perekam: [], isi, tunda: null };
	globalThis.URL.createObjectURL = vi.fn(() => `blob:video-${++nomorUrl}`);
	globalThis.URL.revokeObjectURL = vi.fn();
	window.HTMLMediaElement.prototype.play = vi.fn(async () => {});

	const stream = () => {
		const track = { stop: vi.fn(), addEventListener: vi.fn() };
		kamera.tracks.push(track);
		return { getTracks: () => [track], getVideoTracks: () => [track] };
	};
	kamera.getUserMedia = vi.fn(async () => {
		if (galat) throw Object.assign(new Error(galat), { name: galat });
		if (kamera.tunda) await kamera.tunda;
		return stream();
	});
	Object.defineProperty(navigator, "mediaDevices", {
		value: { getUserMedia: kamera.getUserMedia },
		configurable: true,
	});

	window.MediaRecorder = class {
		static isTypeSupported = (nama) => tipe.includes(nama);
		constructor(_stream, options) {
			this.mimeType = options.mimeType;
			this.options = options;
			this.state = "inactive";
			kamera.perekam.push(this);
		}
		start() {
			this.state = "recording";
		}
		stop() {
			this.state = "inactive";
			this.ondataavailable?.({ data: new Blob([kamera.isi], { type: this.mimeType }) });
			this.onstop?.();
		}
	};
	return kamera;
}

// status: urutan status HTTP per unggahan (habis = 200). tahan = jangan selesaikan sendiri.
export function mockUnggah({ status = [], tahan = false } = {}) {
	const unggahan = [];
	globalThis.XMLHttpRequest = class {
		upload = {};
		open(method, url) {
			Object.assign(this, { method, url, headers: {} });
		}
		setRequestHeader(nama, nilai) {
			this.headers[nama] = nilai;
		}
		send(form) {
			this.form = form;
			unggahan.push(this);
			const nomor = unggahan.length;
			if (!tahan) Promise.resolve().then(() => this.jawab(status[nomor - 1] || 200, nomor));
		}
		jawab(kode = 200, nomor = unggahan.indexOf(this) + 1) {
			this.status = kode;
			this.responseText = kode === 200 ? JSON.stringify({ message: { name: `FILE-${nomor}` } }) : "<html/>";
			this.onload();
		}
		abort() {
			this.dibatalkan = true;
			this.onabort?.();
		}
	};
	return unggahan;
}

export async function rekamVideo(wrapper, jumlah = 1) {
	for (let i = 0; i < jumlah; i++) {
		await wrapper.find('[data-test="rekam"]').trigger("click");
		await flushPromises();
		await wrapper.find('[data-test="mulai"]').trigger("click");
		await wrapper.find('[data-test="berhenti"]').trigger("click");
		await flushPromises();
	}
}
