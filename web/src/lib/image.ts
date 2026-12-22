// Profile pictures: shrink on the device before uploading – a small JPEG instead of a camera photo
// of several MB. Reads the whole picture first (a photo that is only in the cloud fails here with a
// clear message instead of half-arriving on the server), turns HEIC (iPhone) into JPEG where the
// browser can show it, and keeps the orientation of the photo.

export const AVATAR_SIZE = 512;

/** Draws the picture at most `max` px wide/high and returns it as JPEG. */
export async function shrinkImage(file: Blob, max = AVATAR_SIZE): Promise<Blob> {
	const source = await decode(file);
	const scale = Math.min(1, max / Math.max(source.width, source.height));
	const width = Math.max(1, Math.round(source.width * scale));
	const height = Math.max(1, Math.round(source.height * scale));
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Das Bild konnte nicht verarbeitet werden.');
	ctx.fillStyle = '#fff'; // transparent PNGs get a white background in the JPEG
	ctx.fillRect(0, 0, width, height);
	ctx.drawImage(source.image, 0, 0, width, height);
	if ('close' in source.image) source.image.close();
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
	if (!blob) throw new Error('Das Bild konnte nicht verarbeitet werden.');
	return blob;
}

type Decoded = { image: ImageBitmap | HTMLImageElement; width: number; height: number };

async function decode(file: Blob): Promise<Decoded> {
	try {
		const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
		return { image: bitmap, width: bitmap.width, height: bitmap.height };
	} catch {
		// Some browsers (e.g. Safari with HEIC) can show the picture in an <img> but not decode it here.
		const url = URL.createObjectURL(file);
		try {
			const img = new Image();
			img.src = url;
			await img.decode();
			return { image: img, width: img.naturalWidth, height: img.naturalHeight };
		} catch {
			throw new Error(
				'Dieses Bild kann nicht gelesen werden. Wähle bitte ein anderes Foto (JPG oder PNG). Liegt es nur in der Cloud (z. B. Google Fotos, iCloud), lade es zuerst aufs Handy.'
			);
		} finally {
			URL.revokeObjectURL(url);
		}
	}
}
