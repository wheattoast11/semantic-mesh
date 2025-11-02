// OpenTelemetry tracing infrastructure for semantic-mesh
import { trace, context, propagation } from '@opentelemetry/api';
import type {
  Span,
  SpanOptions,
  Tracer,
  Context,
} from '@opentelemetry/api';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import {
  BatchSpanProcessor,
  ConsoleSpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { Resource } from '@opentelemetry/resources';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';
import type { TracingConfig } from './config.js';
import {
  DEFAULT_TRACING_CONFIG,
  SPAN_NAMES,
  SEMANTIC_ATTRIBUTES,
  SpanKind,
  SpanStatusCode,
} from './config.js';

let provider: NodeTracerProvider | null = null;
let tracer: Tracer | null = null;
let config: TracingConfig = DEFAULT_TRACING_CONFIG;

/**
 * Initialize OpenTelemetry tracing with provided configuration
 */
export function initializeTracing(userConfig?: Partial<TracingConfig>): void {
  config = { ...DEFAULT_TRACING_CONFIG, ...userConfig };

  if (!config.enabled) {
    console.log('OpenTelemetry tracing is disabled');
    return;
  }

  // Create resource with service information
  const resource = Resource.default().merge(
    new Resource({
      [SemanticResourceAttributes.SERVICE_NAME]: config.serviceName,
      [SemanticResourceAttributes.SERVICE_VERSION]: config.serviceVersion,
    })
  );

  // Create provider
  provider = new NodeTracerProvider({
    resource,
    // Use parent-based sampling with configured rate
    sampler: {
      shouldSample: (context, _traceId, _spanName, _spanKind, _attributes, _links) => {
        // Always sample if parent is sampled
        const parentSpan = trace.getSpan(context);
        if (parentSpan?.spanContext().traceFlags === 1) {
          return { decision: 1 }; // RECORD_AND_SAMPLED
        }

        // Otherwise use sampling rate
        const random = Math.random();
        if (random < config.samplingRate) {
          return { decision: 1 }; // RECORD_AND_SAMPLED
        }

        return { decision: 0 }; // NOT_RECORD
      },
      toString: () => `ParentBasedWithRate(${config.samplingRate})`,
    },
  });

  // Configure exporters
  if (config.console) {
    // Console exporter for development
    provider.addSpanProcessor(new SimpleSpanProcessor(new ConsoleSpanExporter()));
  }

  if (config.exporterEndpoint) {
    // OTLP exporter for production (Jaeger, Zipkin, etc.)
    const otlpExporter = new OTLPTraceExporter({
      url: config.exporterEndpoint,
      headers: {},
    });
    provider.addSpanProcessor(new BatchSpanProcessor(otlpExporter));
  }

  // Register provider
  provider.register();

  // Get tracer
  tracer = trace.getTracer(config.serviceName, config.serviceVersion);

  console.log(
    `OpenTelemetry tracing initialized: service=${config.serviceName}, ` +
      `endpoint=${config.exporterEndpoint}, sampling=${config.samplingRate * 100}%`
  );
}

/**
 * Shutdown tracing gracefully
 */
export async function shutdownTracing(): Promise<void> {
  if (provider) {
    await provider.shutdown();
    provider = null;
    tracer = null;
    console.log('OpenTelemetry tracing shutdown complete');
  }
}

/**
 * Get the current tracer instance
 */
export function getTracer(): Tracer {
  if (!tracer) {
    // Auto-initialize with defaults if not initialized
    initializeTracing();
  }
  return tracer!;
}

/**
 * Check if tracing is enabled
 */
export function isTracingEnabled(): boolean {
  return config.enabled && tracer !== null;
}

/**
 * Get current tracing configuration
 */
export function getTracingConfig(): TracingConfig {
  return { ...config };
}

/**
 * Start a new span with semantic attributes
 */
export function startSpan(
  name: string,
  options?: SpanOptions,
  contextToUse?: Context
): Span {
  const currentTracer = getTracer();
  const ctx = contextToUse || context.active();
  return currentTracer.startSpan(name, options, ctx);
}

/**
 * Execute a function within a span context
 */
export async function withSpan<T>(
  name: string,
  fn: (span: Span) => Promise<T>,
  options?: SpanOptions
): Promise<T> {
  const span = startSpan(name, options);
  const ctx = trace.setSpan(context.active(), span);

  try {
    const result = await context.with(ctx, () => fn(span));
    span.setStatus({ code: SpanStatusCode.OK });
    return result;
  } catch (error) {
    span.recordException(error as Error);
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  } finally {
    span.end();
  }
}

/**
 * Execute a synchronous function within a span context
 */
export function withSpanSync<T>(
  name: string,
  fn: (span: Span) => T,
  options?: SpanOptions
): T {
  const span = startSpan(name, options);
  const ctx = trace.setSpan(context.active(), span);

  try {
    const result = context.with(ctx, () => fn(span));
    span.setStatus({ code: SpanStatusCode.OK });
    return result;
  } catch (error) {
    span.recordException(error as Error);
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  } finally {
    span.end();
  }
}

/**
 * Get the current active span
 */
export function getActiveSpan(): Span | undefined {
  return trace.getSpan(context.active());
}

/**
 * Get trace context from current span
 */
export function getTraceContext(): { traceId: string; spanId: string } | null {
  const span = getActiveSpan();
  if (!span) return null;

  const spanContext = span.spanContext();
  return {
    traceId: spanContext.traceId,
    spanId: spanContext.spanId,
  };
}

/**
 * Inject trace context into a carrier (e.g., event metadata)
 */
export function injectTraceContext(carrier: Record<string, any>): void {
  propagation.inject(context.active(), carrier, {
    set: (carrier, key, value) => {
      carrier[key] = value;
    },
  });
}

/**
 * Extract trace context from a carrier and set as active context
 */
export function extractTraceContext(carrier: Record<string, any>): Context {
  return propagation.extract(context.active(), carrier, {
    keys: (carrier) => Object.keys(carrier),
    get: (carrier, key) => carrier[key],
  });
}

/**
 * Add event attributes to current span
 */
export function addEventAttributes(attributes: Record<string, string | number | boolean>): void {
  const span = getActiveSpan();
  if (span) {
    span.setAttributes(attributes);
  }
}

/**
 * Record an event on the current span
 */
export function recordEvent(name: string, attributes?: Record<string, any>): void {
  const span = getActiveSpan();
  if (span) {
    span.addEvent(name, attributes);
  }
}

/**
 * Create a span link (for connecting related but non-parent-child spans)
 */
export function createSpanLink(traceId: string, spanId: string) {
  return {
    context: {
      traceId,
      spanId,
      traceFlags: 1,
    },
  };
}

// Re-export commonly used types and utilities
export { trace, context, propagation, SpanKind, SpanStatusCode };
export { SPAN_NAMES, SEMANTIC_ATTRIBUTES };
export type { Span, Tracer, Context, SpanOptions };
