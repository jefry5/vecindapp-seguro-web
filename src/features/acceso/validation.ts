// Mensajes confirmados en Figma (nodos 626:8471, 626:8490, 626:8530):
// email vacío/ inválido, password vacío / corto, dni formato, repeat.
// El resto sigue el mismo patrón "Ingresa tu…" por consistencia; no hay
// estado de Figma que lo confirme campo a campo.

export function emailError(value: string): string | undefined {
  if (value.trim() === '') return 'Ingresa tu correo.'
  const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  return isValid ? undefined : 'Ingresa un correo válido.'
}

export function passwordRequiredError(value: string): string | undefined {
  return value === '' ? 'Ingresa tu contraseña.' : undefined
}

export function passwordMinLengthError(value: string): string | undefined {
  if (value === '') return 'Ingresa tu contraseña.'
  return value.length < 8 ? 'Usa al menos 8 caracteres.' : undefined
}

/** Igual que `Phone` en FastAPI: obligatorio, 1-32 caracteres sin espacios extremos. */
export function phoneError(value: string): string | undefined {
  const phone = value.trim()
  if (phone === '') return 'Ingresa tu teléfono.'
  return phone.length > 32
    ? 'El teléfono no puede tener más de 32 caracteres.'
    : undefined
}

export function dniError(value: string): string | undefined {
  if (value.trim() === '') return 'Ingresa tu DNI.'
  return /^\d{8}$/.test(value) ? undefined : 'El DNI debe tener 8 dígitos.'
}

export function repeatPasswordError(
  password: string,
  repeat: string,
): string | undefined {
  if (repeat === '') return 'Confirma tu contraseña.'
  return password === repeat ? undefined : 'Las contraseñas no coinciden.'
}

export function requiredError(
  value: string,
  message: string,
): string | undefined {
  return value.trim() === '' ? message : undefined
}
