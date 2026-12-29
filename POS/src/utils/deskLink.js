// POS never opens Desk: store accounts are blocked there (nextend.work_home).
const DESK_PATH = /^\/(desk|app|beranda-kerja)(\/|$|\?|#)/

/** True for a same-origin address that would open Desk or Beranda Kerja. */
export function isDeskLink(href) {
	try {
		const url = new URL(href, window.location.origin)
		return url.origin === window.location.origin && DESK_PATH.test(url.pathname)
	} catch {
		return false
	}
}

/** Guide HTML with its Desk links turned into plain text. */
export function tanpaTautanDesk(html) {
	const box = document.createElement("template")
	box.innerHTML = html || ""
	for (const a of box.content.querySelectorAll("a[href]")) {
		if (isDeskLink(a.getAttribute("href"))) a.replaceWith(...a.childNodes)
	}
	return box.innerHTML
}
