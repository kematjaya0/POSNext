// Perekaman dan unggah video bukti (Tuang Tinta). Tanpa suara: tidak perlu izin mikrofon
// dan berkasnya kecil (~11 MB per menit pada 1,5 Mbps).

export const MAKS_DETIK = 60;
export const MAKS_BYTE = 25 * 1024 * 1024; // batas berkas bawaan server
export const BIT_PER_DETIK = 1_500_000;

export const KAMERA = {
	audio: false,
	video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
};

// MP4 dulu (bisa diputar di iPhone dan Android), baru WebM.
const TIPE = [
	"video/mp4;codecs=avc1",
	"video/mp4",
	"video/webm;codecs=vp9",
	"video/webm;codecs=vp8",
	"video/webm",
];

export function pilihTipe() {
	return TIPE.find((tipe) => window.MediaRecorder?.isTypeSupported?.(tipe)) || "";
}

export function ekstensi(tipe) {
	if (/mp4/.test(tipe)) return "mp4";
	if (/quicktime/.test(tipe)) return "mov";
	return "webm";
}

/** Alasan kamera tidak bisa dipakai, atau "" bila browser ini bisa merekam. */
export function halanganRekam() {
	if (window.isSecureContext === false) {
		return __("Kamera hanya bisa dipakai lewat alamat yang aman (HTTPS). Buka POS lewat alamat https://.");
	}
	if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !pilihTipe()) {
		return __("Browser ini tidak bisa merekam video. Buka POS dengan Chrome atau Safari versi terbaru.");
	}
	return "";
}

export function pesanKamera(err) {
	const nama = err?.name || "";
	if (nama === "NotAllowedError" || nama === "SecurityError") {
		return __("Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, lalu ketuk Rekam video lagi.");
	}
	if (nama === "NotFoundError" || nama === "OverconstrainedError") {
		return __("Kamera tidak ditemukan. Gunakan HP atau komputer yang punya kamera.");
	}
	if (nama === "NotReadableError" || nama === "AbortError") {
		return __("Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu ketuk Rekam video lagi.");
	}
	return __("Kamera gagal dibuka. Muat ulang halaman POS lalu coba lagi.");
}

/**
 * Unggah privat lewat upload_file. XHR, bukan fetch, supaya ada kemajuan.
 * @returns {{ selesai: Promise<string>, batal: () => void }} selesai = nama File.
 */
export function unggahVideo(blob, namaBerkas, onKemajuan) {
	const xhr = new XMLHttpRequest();
	const selesai = new Promise((resolve, reject) => {
		const gagal = (pesan) => reject(new Error(pesan));
		const umum = __("Video gagal diunggah. Periksa sinyal, lalu ketuk Coba lagi.");
		xhr.upload.onprogress = (event) => {
			if (event.lengthComputable) onKemajuan(Math.round((event.loaded / event.total) * 100));
		};
		xhr.onload = () => {
			let data = {};
			try {
				data = JSON.parse(xhr.responseText);
			} catch {
				// Halaman galat (mis. 413/502) bukan JSON
			}
			if (xhr.status === 413) gagal(__("Video terlalu besar untuk diunggah. Hapus lalu rekam lebih pendek."));
			else if (xhr.status >= 200 && xhr.status < 300 && data.message?.name) resolve(data.message.name);
			else gagal(umum);
		};
		xhr.onerror = xhr.ontimeout = xhr.onabort = () => gagal(umum);
		const form = new FormData();
		form.append("file", blob, namaBerkas);
		form.append("is_private", "1");
		xhr.open("POST", "/api/method/upload_file");
		xhr.timeout = 5 * 60 * 1000;
		xhr.setRequestHeader("Accept", "application/json");
		xhr.setRequestHeader("X-Frappe-CSRF-Token", window.csrf_token || "");
		xhr.send(form);
	});
	return { selesai, batal: () => xhr.abort() };
}
