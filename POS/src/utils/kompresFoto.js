// Foto kamera HP bisa 5-10 MB: diperkecil dulu supaya cepat terunggah di jaringan toko.
const SISI_MAKS = 1600;

export async function kompresFoto(file) {
	if (typeof createImageBitmap !== "function" || !file.type.startsWith("image/")) return file;
	try {
		const bitmap = await createImageBitmap(file);
		const skala = Math.min(1, SISI_MAKS / Math.max(bitmap.width, bitmap.height));
		if (skala === 1 && file.size < 1_500_000) return file;
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(bitmap.width * skala);
		canvas.height = Math.round(bitmap.height * skala);
		canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
		return blob ? new File([blob], `${file.name.replace(/\.\w+$/, "")}.jpg`, { type: "image/jpeg" }) : file;
	} catch {
		return file;
	}
}
