import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/** Locale-aware drop-ins for next/link & next/navigation — always import these instead. */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
