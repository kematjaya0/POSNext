// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("frappe-ui", () => ({ FeatherIcon: { template: "<i />" } }));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import VideoDaftar from "@/components/sale/VideoDaftar.vue";
import VideoDokumentasi from "@/components/sale/VideoDokumentasi.vue";
import { mockKamera, mockUnggah, rekamVideo } from "./videoMock.js";

function pasang(props = {}) {
	const wrapper = mount(VideoDokumentasi, {
		props: {
			judul: "Video saat menuang",
			maks: 3,
			modelValue: [],
			"onUpdate:modelValue": (modelValue) => wrapper.setProps({ modelValue }),
			sibuk: false,
			"onUpdate:sibuk": (sibuk) => wrapper.setProps({ sibuk }),
			...props,
		},
		global: { mocks: { __: globalThis.__ } },
	});
	return wrapper;
}

const klik = async (wrapper, nama) => {
	await wrapper.find(`[data-test="${nama}"]`).trigger("click");
	await flushPromises();
};
const pesan = (wrapper) => wrapper.find('[data-test="video-pesan"]').text();

function sembunyikanHalaman() {
	Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
	document.dispatchEvent(new Event("visibilitychange"));
}

describe("VideoDokumentasi", () => {
	let kamera;
	let unggahan;

	beforeEach(() => {
		window.isSecureContext = true;
		window.csrf_token = "token-uji";
		kamera = mockKamera();
		unggahan = mockUnggah();
	});
	afterEach(() => {
		vi.useRealTimers();
		Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
	});

	it("merekam tanpa suara lewat kamera belakang, lalu mengunggah privat sebagai MP4", async () => {
		const wrapper = pasang();
		await klik(wrapper, "rekam");
		const constraints = kamera.getUserMedia.mock.calls[0][0];
		expect(constraints.audio).toBe(false);
		expect(constraints.video.facingMode).toEqual({ ideal: "environment" });
		expect(wrapper.props("sibuk")).toBe(true);

		await klik(wrapper, "mulai");
		expect(kamera.perekam[0].options).toEqual({ mimeType: "video/mp4", videoBitsPerSecond: 1_500_000 });
		expect(wrapper.find('[data-test="waktu-rekam"]').text()).toContain("0:00 / 1:00");
		await klik(wrapper, "berhenti");

		expect(unggahan).toHaveLength(1);
		expect(unggahan[0].url).toBe("/api/method/upload_file");
		expect(unggahan[0].headers["X-Frappe-CSRF-Token"]).toBe("token-uji");
		expect(unggahan[0].form.get("is_private")).toBe("1");
		expect(unggahan[0].form.get("file").name).toMatch(/\.mp4$/);
		expect(wrapper.props("modelValue")[0].name).toBe("FILE-1");
		expect(wrapper.find('[data-test="terunggah"]').exists()).toBe(true);
		expect(wrapper.find('[data-test="video-0"] video').attributes("preload")).toBe("metadata");
		expect(wrapper.props("sibuk")).toBe(false);
		// Kamera dimatikan begitu selesai.
		expect(kamera.tracks[0].stop).toHaveBeenCalled();
	});

	it("tanpa dukungan MP4 memakai WebM dengan ekstensi .webm", async () => {
		kamera = mockKamera({ tipe: ["video/webm"] });
		const wrapper = pasang();
		await rekamVideo(wrapper);
		expect(unggahan[0].form.get("file").name).toMatch(/\.webm$/);
	});

	it("berhenti otomatis pada 60 detik", async () => {
		vi.useFakeTimers();
		const wrapper = pasang();
		await klik(wrapper, "rekam");
		await klik(wrapper, "mulai");
		await vi.advanceTimersByTimeAsync(12_000);
		expect(wrapper.find('[data-test="waktu-rekam"]').text()).toContain("0:12 / 1:00");
		expect(wrapper.text()).toContain("Sisa 0:48");
		await vi.advanceTimersByTimeAsync(49_000);
		expect(kamera.perekam[0].state).toBe("inactive");
		expect(wrapper.find('[data-test="video-0"]').text()).toContain("Video 1 · 1:00");
	});

	it("maksimal 3 video; menghapus satu memunculkan tombol lagi dan mencabut pratinjaunya", async () => {
		const wrapper = pasang();
		await rekamVideo(wrapper, 3);
		expect(wrapper.findAll('[data-test^="video-"]')).toHaveLength(3);
		expect(wrapper.find('[data-test="rekam"]').exists()).toBe(false);
		await wrapper.findAll('[data-test="hapus-video"]')[0].trigger("click");
		await flushPromises();
		expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:video-1");
		expect(wrapper.find('[data-test="rekam"]').text()).toBe("Rekam video lagi");
	});

	it("unggah gagal: rekaman tetap ada dan Coba lagi mengirim rekaman yang sama", async () => {
		unggahan = mockUnggah({ status: [500] });
		const wrapper = pasang();
		await rekamVideo(wrapper);
		expect(wrapper.find('[data-test="video-gagal"]').text()).toBe(
			"Video gagal diunggah. Periksa sinyal, lalu ketuk Coba lagi."
		);
		const [row] = wrapper.props("modelValue");
		expect(row.name).toBe("");
		await klik(wrapper, "coba-lagi");
		expect(unggahan).toHaveLength(2);
		expect(unggahan[1].form.get("file").size).toBe(unggahan[0].form.get("file").size);
		expect(row.name).toBe("FILE-2");
		expect(wrapper.find('[data-test="video-gagal"]').exists()).toBe(false);
	});

	it("menampilkan kemajuan unggah, dan Hapus membatalkan unggahan", async () => {
		unggahan = mockUnggah({ tahan: true });
		const wrapper = pasang();
		await rekamVideo(wrapper);
		unggahan[0].upload.onprogress({ lengthComputable: true, loaded: 4, total: 10 });
		await flushPromises();
		expect(wrapper.find('[data-test="mengunggah"]').text()).toBe("Mengunggah... 40%");
		await klik(wrapper, "hapus-video");
		expect(unggahan[0].dibatalkan).toBe(true);
		expect(wrapper.props("modelValue")).toEqual([]);
	});

	it.each([
		["NotAllowedError", "Izin kamera ditolak. Izinkan kamera untuk situs ini"],
		["NotFoundError", "Kamera tidak ditemukan."],
		["NotReadableError", "Kamera sedang dipakai aplikasi lain."],
		["TypeError", "Kamera gagal dibuka."],
	])("kamera gagal (%s) memberi pesan yang bisa ditindaklanjuti", async (galat, teks) => {
		kamera = mockKamera({ galat });
		const wrapper = pasang();
		await klik(wrapper, "rekam");
		expect(pesan(wrapper)).toContain(teks);
		expect(wrapper.find('[data-test="perekam"]').exists()).toBe(false);
		expect(wrapper.find('[data-test="rekam"]').exists()).toBe(true);
		expect(wrapper.props("sibuk")).toBe(false);
	});

	it("menolak halaman tanpa HTTPS dan browser tanpa perekam, tanpa membuka kamera", async () => {
		window.isSecureContext = false;
		const wrapper = pasang();
		await klik(wrapper, "rekam");
		expect(pesan(wrapper)).toContain("alamat yang aman (HTTPS)");

		window.isSecureContext = true;
		delete window.MediaRecorder;
		await klik(wrapper, "rekam");
		expect(pesan(wrapper)).toContain("Browser ini tidak bisa merekam video.");
		expect(kamera.getUserMedia).not.toHaveBeenCalled();
	});

	it("rekaman kosong dan berkas lebih dari 25 MB ditolak tanpa diunggah", async () => {
		kamera.isi = "";
		const wrapper = pasang();
		await rekamVideo(wrapper);
		expect(pesan(wrapper)).toContain("Rekaman kosong.");

		kamera.isi = new Uint8Array(25 * 1024 * 1024 + 1);
		await rekamVideo(wrapper);
		expect(pesan(wrapper)).toContain("melebihi batas 25 MB");
		expect(unggahan).toHaveLength(0);
		expect(wrapper.props("modelValue")).toEqual([]);
	});

	it("Batal saat merekam membuang rekaman dan mematikan kamera", async () => {
		const wrapper = pasang();
		await klik(wrapper, "rekam");
		await klik(wrapper, "mulai");
		await klik(wrapper, "batal-rekam");
		expect(kamera.tracks[0].stop).toHaveBeenCalled();
		expect(wrapper.props("modelValue")).toEqual([]);
		expect(unggahan).toHaveLength(0);
	});

	it("layar ditinggalkan saat merekam: hasil disimpan dan kamera mati", async () => {
		const wrapper = pasang();
		await klik(wrapper, "rekam");
		await klik(wrapper, "mulai");
		sembunyikanHalaman();
		await flushPromises();
		expect(kamera.tracks[0].stop).toHaveBeenCalled();
		expect(unggahan).toHaveLength(1);
		expect(pesan(wrapper)).toContain("Rekaman dihentikan karena layar ditinggalkan.");
	});

	it("tab disembunyikan (aktif=false) saat pratinjau: kamera dilepas", async () => {
		const wrapper = pasang();
		await klik(wrapper, "rekam");
		await wrapper.setProps({ aktif: false });
		expect(kamera.tracks[0].stop).toHaveBeenCalled();
		expect(wrapper.find('[data-test="perekam"]').exists()).toBe(false);
	});

	it("komponen dilepas saat merekam: kamera mati, tidak ada unggahan, object URL dicabut", async () => {
		const wrapper = pasang();
		await rekamVideo(wrapper);
		await klik(wrapper, "rekam");
		await klik(wrapper, "mulai");
		wrapper.unmount();
		expect(kamera.tracks[1].stop).toHaveBeenCalled();
		expect(unggahan).toHaveLength(1);
		expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:video-1");
	});

	it("izin yang baru diberikan setelah komponen ditutup: kamera langsung dimatikan", async () => {
		let beriIzin;
		kamera.tunda = new Promise((resolve) => (beriIzin = resolve));
		const wrapper = pasang();
		await klik(wrapper, "rekam");
		expect(wrapper.find('[data-test="perekam"]').text()).toContain("Membuka kamera...");
		wrapper.unmount();
		beriIzin();
		await flushPromises();
		expect(kamera.tracks[0].stop).toHaveBeenCalled();
	});

	it("dipasang lagi: video yang sudah direkam tampil kembali", async () => {
		const wrapper = pasang();
		await rekamVideo(wrapper);
		const rows = wrapper.props("modelValue");
		wrapper.unmount();
		const lagi = pasang({ modelValue: rows });
		expect(lagi.find('[data-test="video-0"] video').attributes("src")).toMatch(/^blob:video-/);
	});
});

describe("VideoDaftar", () => {
	it("memutar video terlampir dengan hanya metadata yang diunduh", () => {
		const wrapper = mount(VideoDaftar, {
			props: { video: ["/private/files/a.mp4", "/private/files/b.webm"] },
			global: { mocks: { __: globalThis.__ } },
		});
		const video = wrapper.findAll("video");
		expect(video.map((v) => v.attributes("src"))).toEqual([
			"/private/files/a.mp4#t=0.1",
			"/private/files/b.webm#t=0.1",
		]);
		expect(video[0].attributes("preload")).toBe("metadata");
		expect(wrapper.find("a").attributes("href")).toBe("/private/files/a.mp4");
	});

	it("kosong untuk dokumen lama tanpa video", () => {
		const wrapper = mount(VideoDaftar, { global: { mocks: { __: globalThis.__ } } });
		expect(wrapper.find('[data-test="daftar-video"]').exists()).toBe(false);
	});
});
