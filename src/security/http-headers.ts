/**
 * HTTP Security Headers - Middleware for secure HTTP responses
 *
 * Implements security headers:
 * - Content-Security-Policy (CSP)
 * - X-Content-Type-Options
 * - X-Frame-Options
 * - Strict-Transport-Security (HSTS)
 * - X-XSS-Protection
 * - Referrer-Policy
 * - Permissions-Policy
 */

import type { IncomingMessage, ServerResponse } from 'http';

export interface SecurityHeadersConfig {
  // Content Security Policy
  csp?: {
    enabled: boolean;
    directives?: {
      defaultSrc?: string[];
      scriptSrc?: string[];
      styleSrc?: string[];
      imgSrc?: string[];
      connectSrc?: string[];
      fontSrc?: string[];
      objectSrc?: string[];
      mediaSrc?: string[];
      frameSrc?: string[];
      workerSrc?: string[];
      formAction?: string[];
      upgradeInsecureRequests?: boolean;
      blockAllMixedContent?: boolean;
    };
    reportUri?: string;
    reportOnly?: boolean; // Report violations without blocking
  };

  // HSTS (only enable if using HTTPS)
  hsts?: {
    enabled: boolean;
    maxAge?: number; // Seconds, default: 31536000 (1 year)
    includeSubDomains?: boolean;
    preload?: boolean;
  };

  // X-Frame-Options
  frameOptions?: 'DENY' | 'SAMEORIGIN' | { allow: string };

  // Referrer-Policy
  referrerPolicy?:
    | 'no-referrer'
    | 'no-referrer-when-downgrade'
    | 'origin'
    | 'origin-when-cross-origin'
    | 'same-origin'
    | 'strict-origin'
    | 'strict-origin-when-cross-origin'
    | 'unsafe-url';

  // Permissions-Policy (formerly Feature-Policy)
  permissionsPolicy?: {
    camera?: string[];
    microphone?: string[];
    geolocation?: string[];
    payment?: string[];
    usb?: string[];
    fullscreen?: string[];
    autoplay?: string[];
  };

  // Additional headers
  noSniff?: boolean; // X-Content-Type-Options: nosniff
  xssProtection?: boolean; // X-XSS-Protection (legacy, but still useful)
  dnsPrefetchControl?: boolean; // X-DNS-Prefetch-Control
  downloadOptions?: boolean; // X-Download-Options (IE8+)
  contentTypeOptions?: boolean; // X-Content-Type-Options
}

/**
 * Default security configuration for production
 */
export const DEFAULT_SECURITY_CONFIG: SecurityHeadersConfig = {
  csp: {
    enabled: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"], // Adjust based on needs
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
      workerSrc: ["'self'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: true,
      blockAllMixedContent: true,
    },
    reportOnly: false,
  },
  hsts: {
    enabled: false, // Only enable if using HTTPS
    maxAge: 31536000, // 1 year
    includeSubDomains: true,
    preload: false,
  },
  frameOptions: 'DENY',
  referrerPolicy: 'strict-origin-when-cross-origin',
  permissionsPolicy: {
    camera: [],
    microphone: [],
    geolocation: [],
    payment: [],
    usb: [],
    fullscreen: ["'self'"],
    autoplay: [],
  },
  noSniff: true,
  xssProtection: true,
  dnsPrefetchControl: true,
  downloadOptions: true,
  contentTypeOptions: true,
};

/**
 * SecurityHeaders - Apply security headers to HTTP responses
 */
export class SecurityHeaders {
  private config: SecurityHeadersConfig;

  constructor(config: Partial<SecurityHeadersConfig> = {}) {
    this.config = this.mergeConfig(DEFAULT_SECURITY_CONFIG, config);
  }

  /**
   * Apply security headers to a response
   */
  apply(res: ServerResponse): void {
    // Content-Security-Policy
    if (this.config.csp.enabled) {
      const cspHeader = this.buildCSPHeader();
      const headerName = this.config.csp.reportOnly
        ? 'Content-Security-Policy-Report-Only'
        : 'Content-Security-Policy';
      res.setHeader(headerName, cspHeader);
    }

    // HSTS (only if HTTPS)
    if (this.config.hsts.enabled) {
      const hstsValue = this.buildHSTSValue();
      res.setHeader('Strict-Transport-Security', hstsValue);
    }

    // X-Frame-Options
    if (this.config.frameOptions) {
      const frameValue =
        typeof this.config.frameOptions === 'string'
          ? this.config.frameOptions
          : `ALLOW-FROM ${this.config.frameOptions.allow}`;
      res.setHeader('X-Frame-Options', frameValue);
    }

    // X-Content-Type-Options
    if (this.config.noSniff || this.config.contentTypeOptions) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }

    // X-XSS-Protection
    if (this.config.xssProtection) {
      res.setHeader('X-XSS-Protection', '1; mode=block');
    }

    // Referrer-Policy
    if (this.config.referrerPolicy) {
      res.setHeader('Referrer-Policy', this.config.referrerPolicy);
    }

    // Permissions-Policy
    if (this.config.permissionsPolicy) {
      const permissionsValue = this.buildPermissionsPolicyValue();
      if (permissionsValue) {
        res.setHeader('Permissions-Policy', permissionsValue);
      }
    }

    // X-DNS-Prefetch-Control
    if (this.config.dnsPrefetchControl) {
      res.setHeader('X-DNS-Prefetch-Control', 'off');
    }

    // X-Download-Options
    if (this.config.downloadOptions) {
      res.setHeader('X-Download-Options', 'noopen');
    }
  }

  /**
   * Express/Connect middleware
   */
  middleware() {
    return (req: IncomingMessage, res: ServerResponse, next?: () => void) => {
      this.apply(res);
      if (next) next();
    };
  }

  /**
   * Check if connection is HTTPS
   */
  static isHttps(req: IncomingMessage): boolean {
    // Check for HTTPS
    if (req.connection && (req.connection as any).encrypted) {
      return true;
    }

    // Check X-Forwarded-Proto header (for proxies)
    const proto = req.headers['x-forwarded-proto'];
    if (proto === 'https') {
      return true;
    }

    return false;
  }

  /**
   * Enforce HTTPS (redirect HTTP to HTTPS)
   */
  static enforceHttps(options: { trustProxy?: boolean; statusCode?: number } = {}) {
    return (req: IncomingMessage, res: ServerResponse, next?: () => void) => {
      if (SecurityHeaders.isHttps(req)) {
        if (next) next();
        return;
      }

      // Redirect to HTTPS
      const host = req.headers.host || 'localhost';
      const redirectUrl = `https://${host}${req.url}`;

      res.statusCode = options.statusCode || 301; // Permanent redirect
      res.setHeader('Location', redirectUrl);
      res.end();
    };
  }

  // Private methods

  private buildCSPHeader(): string {
    const directives: string[] = [];
    const csp = this.config.csp;

    if (csp.directives) {
      // Add directives
      if (csp.directives.defaultSrc) {
        directives.push(`default-src ${csp.directives.defaultSrc.join(' ')}`);
      }
      if (csp.directives.scriptSrc) {
        directives.push(`script-src ${csp.directives.scriptSrc.join(' ')}`);
      }
      if (csp.directives.styleSrc) {
        directives.push(`style-src ${csp.directives.styleSrc.join(' ')}`);
      }
      if (csp.directives.imgSrc) {
        directives.push(`img-src ${csp.directives.imgSrc.join(' ')}`);
      }
      if (csp.directives.connectSrc) {
        directives.push(`connect-src ${csp.directives.connectSrc.join(' ')}`);
      }
      if (csp.directives.fontSrc) {
        directives.push(`font-src ${csp.directives.fontSrc.join(' ')}`);
      }
      if (csp.directives.objectSrc) {
        directives.push(`object-src ${csp.directives.objectSrc.join(' ')}`);
      }
      if (csp.directives.mediaSrc) {
        directives.push(`media-src ${csp.directives.mediaSrc.join(' ')}`);
      }
      if (csp.directives.frameSrc) {
        directives.push(`frame-src ${csp.directives.frameSrc.join(' ')}`);
      }
      if (csp.directives.workerSrc) {
        directives.push(`worker-src ${csp.directives.workerSrc.join(' ')}`);
      }
      if (csp.directives.formAction) {
        directives.push(`form-action ${csp.directives.formAction.join(' ')}`);
      }
      if (csp.directives.upgradeInsecureRequests) {
        directives.push('upgrade-insecure-requests');
      }
      if (csp.directives.blockAllMixedContent) {
        directives.push('block-all-mixed-content');
      }
    }

    // Add report-uri if configured
    if (csp.reportUri) {
      directives.push(`report-uri ${csp.reportUri}`);
    }

    return directives.join('; ');
  }

  private buildHSTSValue(): string {
    const parts: string[] = [`max-age=${this.config.hsts.maxAge}`];

    if (this.config.hsts.includeSubDomains) {
      parts.push('includeSubDomains');
    }

    if (this.config.hsts.preload) {
      parts.push('preload');
    }

    return parts.join('; ');
  }

  private buildPermissionsPolicyValue(): string {
    const policies: string[] = [];
    const perms = this.config.permissionsPolicy;

    for (const [feature, allowList] of Object.entries(perms)) {
      if (allowList && Array.isArray(allowList)) {
        const value = allowList.length > 0 ? allowList.join(' ') : '()';
        policies.push(`${this.camelToKebab(feature)}=${value}`);
      }
    }

    return policies.join(', ');
  }

  private camelToKebab(str: string): string {
    return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  }

  private mergeConfig<T extends Record<string, any>>(defaults: T, custom: Partial<T>): T {
    const result = { ...defaults };

    for (const key in custom) {
      if (custom[key] !== undefined) {
        if (
          typeof custom[key] === 'object' &&
          !Array.isArray(custom[key]) &&
          custom[key] !== null
        ) {
          result[key] = this.mergeConfig(
            defaults[key] || ({} as any),
            custom[key] as any
          ) as any;
        } else {
          result[key] = custom[key] as any;
        }
      }
    }

    return result;
  }
}

/**
 * Create security headers middleware with default config
 */
export function createSecurityMiddleware(config?: Partial<SecurityHeadersConfig>) {
  const headers = new SecurityHeaders(config);
  return headers.middleware();
}
