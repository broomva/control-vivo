"use client";

import { createAuthClient } from "better-auth/react";

/** Cliente de Better Auth del navegador. Habla con /api/auth en el mismo origen. */
export const authCliente = createAuthClient();
