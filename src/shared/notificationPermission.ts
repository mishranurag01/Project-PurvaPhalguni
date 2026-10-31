/** Explicit-action orchestration, injectable to keep all tests offline. */
export async function requestPushRegistration(deps: {
  permission(): Promise<string>;
  token(): Promise<string>;
  register(token: string): Promise<void>;
  remove(): Promise<void>;
}): Promise<string> {
  if ((await deps.permission()) !== "granted")
    throw new Error(
      "Notification permission was denied. You can change it in browser settings.",
    );
  const token = await deps.token();
  try {
    await deps.register(token);
  } catch (error) {
    await deps.remove();
    throw error;
  }
  return token;
}

export async function removePushRegistration(deps: {
  unregister(): Promise<void>;
  remove(): Promise<void>;
}): Promise<void> {
  try {
    await deps.unregister();
  } finally {
    await deps.remove();
  }
}

/** Renewal must never call requestPermission or restore a remotely disabled subscription. */
export async function renewPushRegistration(deps: {
  permission(): string;
  enabled(): Promise<boolean>;
  token(): Promise<string>;
  register(token: string): Promise<void>;
  remove(): Promise<void>;
}) {
  if (deps.permission() !== "granted" || !(await deps.enabled())) {
    await deps.remove();
    return false;
  }
  await deps.register(await deps.token());
  return true;
}
