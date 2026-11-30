// Small pop-up messages (e.g. "Du kannst dir die Trainer-Rechte nicht selbst entziehen").
export const toast = $state<{ message: string; kind: 'error' | 'info'; id: number }>({ message: '', kind: 'error', id: 0 });

let timer: ReturnType<typeof setTimeout> | undefined;

export function showToast(message: string, kind: 'error' | 'info' = 'error') {
	toast.message = message;
	toast.kind = kind;
	toast.id++;
	clearTimeout(timer);
	timer = setTimeout(() => (toast.message = ''), 6000);
}

export function hideToast() {
	toast.message = '';
}
