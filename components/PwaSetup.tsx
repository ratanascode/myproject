'use client';
import { useEffect } from 'react';
import { registerServiceWorker } from '@/lib/pwa';
export function PwaSetup() { useEffect(() => { registerServiceWorker(); }, []); return null; }
