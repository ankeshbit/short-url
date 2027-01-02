const MIN_PNG_SIZE = 1024;
const QUIET_ZONE_MODULES = 4;

export function initQrModal() {
    const dialog = document.getElementById("qr-dialog");
    const previewWrap = document.getElementById("qr-preview-wrap");
    const canvas = document.getElementById("qr-canvas");
    const urlText = document.getElementById("qr-short-url");
    const errorBox = document.getElementById("qr-error");
    const downloadBtn = document.getElementById("qr-download-btn");
    const closeBtn = document.getElementById("qr-close-btn");

    let activeShortId = "";
    let lastTriggerEl = null;

    function renderQrToCanvas(shortUrl) {
        const qr = window.qrcode(0, "M");
        qr.addData(shortUrl);
        qr.make();

        const moduleCount = qr.getModuleCount();
        const totalModules = moduleCount + QUIET_ZONE_MODULES * 2;
        const cellSize = Math.ceil(MIN_PNG_SIZE / totalModules);
        const size = totalModules * cellSize;

        canvas.width = size;
        canvas.height = size;

        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, size, size);

        ctx.fillStyle = "#000000";
        for (let row = 0; row < moduleCount; row++) {
            for (let col = 0; col < moduleCount; col++) {
                if (qr.isDark(row, col)) {
                    ctx.fillRect(
                        (col + QUIET_ZONE_MODULES) * cellSize,
                        (row + QUIET_ZONE_MODULES) * cellSize,
                        cellSize,
                        cellSize
                    );
                }
            }
        }
    }

    function openQrModal({ shortId, shortUrl, triggerEl }) {
        activeShortId = shortId || "link";
        lastTriggerEl = triggerEl || document.activeElement;

        urlText.textContent = shortUrl || "";
        errorBox.classList.add("hidden");

        if (typeof window.qrcode !== "function") {
            previewWrap.classList.add("hidden");
            downloadBtn.disabled = true;
            errorBox.textContent = "QR code library failed to load. Please refresh and try again.";
            errorBox.classList.remove("hidden");
        } else {
            try {
                renderQrToCanvas(shortUrl);
                previewWrap.classList.remove("hidden");
                downloadBtn.disabled = false;
            } catch {
                previewWrap.classList.add("hidden");
                downloadBtn.disabled = true;
                errorBox.textContent = "Could not generate QR code for this link.";
                errorBox.classList.remove("hidden");
            }
        }

        if (typeof dialog.showModal === "function") {
            dialog.showModal();
        } else {
            dialog.setAttribute("open", "");
        }
    }

    function closeQrModal() {
        if (typeof dialog.close === "function") {
            dialog.close();
        } else {
            dialog.removeAttribute("open");
            restoreFocus();
        }
    }

    function restoreFocus() {
        if (lastTriggerEl && typeof lastTriggerEl.focus === "function" && lastTriggerEl.isConnected) {
            lastTriggerEl.focus();
        }
        lastTriggerEl = null;
    }

    downloadBtn.addEventListener("click", () => {
        if (downloadBtn.disabled) return;
        const link = document.createElement("a");
        link.href = canvas.toDataURL("image/png");
        link.download = `linkly-${activeShortId}.png`;
        link.click();
    });

    closeBtn.addEventListener("click", closeQrModal);

    // Close when clicking the backdrop outside the inner card.
    dialog.addEventListener("click", (e) => {
        if (e.target === dialog) {
            closeQrModal();
        }
    });

    dialog.addEventListener("close", restoreFocus);

    return { openQrModal };
}
