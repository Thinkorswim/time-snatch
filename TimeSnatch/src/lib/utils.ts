import { clsx, type ClassValue } from "clsx"
import { BadgeDisplayFormat, DEFAULT_BADGE_DISPLAY_FORMAT } from "@/models/BadgeDisplayFormat"
import { twMerge } from "tailwind-merge"
import { dayNameFull, t } from "@/lib/i18n"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const validateURL = (url: string) => {
  try {
    // Add `http://` if the protocol is missing
    const normalizedUrl = url.startsWith('http://') || url.startsWith('https://')
      ? url
      : `https://${url}`;

    const parsedUrl = new URL(normalizedUrl);

    // Check if it's a valid domain name (with TLD)
    const isDomain = /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(parsedUrl.hostname);
    
    // Check if it's a valid IPv4 address
    const isIPv4 = /^(\d{1,3}\.){3}\d{1,3}$/.test(parsedUrl.hostname) &&
      parsedUrl.hostname.split('.').every(octet => {
        const num = parseInt(octet, 10);
        return num >= 0 && num <= 255;
      });
    
    // Check if it's a valid IPv6 address (simplified check since URL constructor validates it)
    const isIPv6 = parsedUrl.hostname.startsWith('[') && parsedUrl.hostname.endsWith(']');

    return isDomain || isIPv4 || isIPv6;
  } catch (error) {
    return false;
  }
};

export const extractHighLevelDomain = (url: string): string | null => {
  try {
    const normalizedUrl = url.startsWith('http://') || url.startsWith('https://')
      ? url
      : `https://${url}`;

    const { hostname } = new URL(normalizedUrl); // Extract the hostname

    // Remove the 'www.' prefix if it exists
    const domain = hostname.startsWith('www.') ? hostname.slice(4) : hostname;

    // Check if it's an IP address (IPv4 or IPv6)
    const isIPv4 = /^(\d{1,3}\.){3}\d{1,3}$/.test(domain);
    const isIPv6 = domain.startsWith('[') && domain.endsWith(']');
    
    // For IP addresses, return the IP itself as the "high level domain"
    if (isIPv4 || isIPv6) {
      return domain;
    }

    const parts = domain.split('.');
    if (parts.length > 2) {
      // Remove subdomains, keeping only the domain and extension
      return parts.slice(-2).join('.');
    }

    return domain;
  } catch (error) {
    return null;
  }
};

export const extractHostnameAndDomain = (url: string): string | null => {
  try {
    const normalizedUrl = url.startsWith('http://') || url.startsWith('https://')
      ? url
      : `https://${url}`;

    const { hostname } = new URL(normalizedUrl); // Extract the hostname

    const domain = hostname.startsWith('www.') ? hostname.slice(4) : hostname;

    return domain;
  } catch (error) {
    return null;
  }
};

export const extractPathnameAndParams = (url: string): string | null => {
  try {
    const normalizedUrl = url.startsWith('http://') || url.startsWith('https://')
      ? url
      : `https://${url}`;

    const { pathname, searchParams } = new URL(normalizedUrl); // Extract the hostname
    searchParams.sort();
    
    return pathname.slice(1) + (searchParams.size?"?"+searchParams.toString():"");
  } catch (error) {
    return null;
  }
};

export const hasSubdomain = (url: string | null): boolean => {
  if (!url) return false; // Return false if the URL is null

  try {
    const normalizedUrl = url.startsWith('http://') || url.startsWith('https://')
      ? url
      : `https://${url}`;

    const { hostname } = new URL(normalizedUrl); // Extract the hostname

    // Remove the 'www.' prefix if it exists
    const domain = hostname.startsWith('www.') ? hostname.slice(4) : hostname;

    // Check if it's an IP address (IPv4 or IPv6)
    const isIPv4 = /^(\d{1,3}\.){3}\d{1,3}$/.test(domain);
    const isIPv6 = domain.startsWith('[') && domain.endsWith(']');
    
    // IP addresses don't have subdomains
    if (isIPv4 || isIPv6) {
      return false;
    }

    const parts = domain.split('.');

    // Ensure there are more than two parts and each part is non-empty
    if (parts.length > 2 && parts.every(part => part.length > 0)) {
      return true;
    }

    return false;
  } catch (error) {
    return false;
  }
};

export function convertSecondsToHoursMinutes(seconds: number): { hours: number; minutes: number } {
  if (seconds < 0) return { hours: 0, minutes: 0 };

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  return { hours, minutes };
}

export function convertSecondsToHoursMinutesSeconds(seconds: number): { hours: number; minutes: number; seconds: number } {
  if (seconds < 0) return { hours: 0, minutes: 0, seconds: 0 };

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  return { hours, minutes, seconds: remainingSeconds };
}

export function convertMinutesToMinutesHours(minutes: number): { hours: number; minutes: number } {
  if (minutes < 0) return { hours: 0, minutes: 0 };

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return { hours, minutes: remainingMinutes };
}

export const timeDisplayFormatBadge = (time: number, format: BadgeDisplayFormat = DEFAULT_BADGE_DISPLAY_FORMAT) => {
  const { hours, minutes, seconds } = convertSecondsToHoursMinutesSeconds(time)
  let timeString = ""

  if (hours > 0) {
    // Seconds don't fit on the badge next to hours, so both formats show h:mm.
    timeString += `${hours}:` + `${minutes}`.padStart(2, '0')
  } else if (format === BadgeDisplayFormat.Minutes && minutes > 0) {
    timeString += `${minutes}m`
  } else {
    // The last minute always counts down in seconds.
    timeString += `${minutes}` + ":" + `${seconds}`.padStart(2, '0')
  }

  return timeString
}

export const timeDisplayFormat = (time: number, isVariable: boolean = false, isChart: boolean = false) => {
  if (!isChart) {
    if (isVariable) {
      if (time <= 0) {
        if (time == 0) return t("form.blocked" as any)
        else return t("common.dayOff" as any)
      }
    } else {
      if (time <= 0) return t("form.blocked" as any)
    }
  }

  const { hours, minutes, seconds } = convertSecondsToHoursMinutesSeconds(time)
  let timeString = ""


  if (hours > 0) {
    timeString += `${hours}:` + `${minutes}`.padStart(2, '0') + ":"
  } else {
    timeString += `${minutes}` + ":"
  }

  timeString += `${seconds}`.padStart(2, '0')

  return timeString
}

export const scheduledBlockDisplay = (range: { start: number, end: number }) => {

  const { hours: startHours, minutes: startMinutes } = convertMinutesToMinutesHours(range.start)
  const { hours: endHours, minutes: endMinutes } = convertMinutesToMinutesHours(range.end)

  return `${startHours}`.padStart(2, '0') + ":" + `${startMinutes}`.padStart(2, '0') + " - " + `${endHours}`.padStart(2, '0') + ":" + `${endMinutes}`.padStart(2, '0')
}

export function updateObjectKeyAndData<T>(
  obj: Record<string, T>,
  targetKey: string,
  newKey: string,
  newData: T
): Record<string, T> {
  const newObject: Record<string, T> = {};

  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      if (key === targetKey) {
        // Replace the target key and data
        newObject[newKey] = newData;
      } else {
        // Copy other keys and values as is
        newObject[key] = obj[key];
      }
    }
  }

  return newObject;
}

const toHex = (buffer: ArrayBuffer | Uint8Array): string =>
  Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

// Slow on purpose and salted, so a leaked hash can't simply be looked up.
const PASSWORD_ITERATIONS = 600_000;

const hashPassword = async (plainText: string, salt: string, iterations: number): Promise<string> => {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(plainText), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations },
    key,
    256
  );
  return `pbkdf2:${iterations}:${salt}:${toHex(bits)}`;
};

export const encryptPassword = (plainText: string): Promise<string> =>
  hashPassword(plainText, toHex(crypto.getRandomValues(new Uint8Array(16))), PASSWORD_ITERATIONS);

export const compareEncrypted = async (plainText: string, hashedValue: string) => {
  const [scheme, iterations, salt] = hashedValue.split(':');
  if (scheme === 'pbkdf2') {
    return (await hashPassword(plainText, salt, Number(iterations))) === hashedValue;
  }
  // Set before version 4.1.
  return toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(plainText))) === hashedValue;
};

export const numberToDay = (day: number) => {
  if (day < 0 || day > 6) return "";
  return dayNameFull(day);
};