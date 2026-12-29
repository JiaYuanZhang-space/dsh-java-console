import { isAbsolute, resolve } from 'node:path'
import {
  ROUTE,
  disposeAll,
  getState,
  invalidate,
  restartService,
  saveGroups,
  saveToolchainSettings,
  startService,
  stopService,
} from './engine.js'

export const name = '@jiayuanzhang-space/dsh-java-console'

export const inject = ['connection', 'sessions', 'tools']

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function workspaceFrom(ctx, sessionId, explicit) {
  if (typeof explicit === 'string' && explicit.trim() !== '' && isAbsolute(explicit)) {
    return resolve(explicit)
  }
  if (typeof sessionId === 'string' && sessionId !== '') {
    try {
      const session = ctx.sessions.get(sessionId)
      const cwd = session?.header?.cwd
      if (typeof cwd === 'string' && cwd !== '') return cwd
    } catch {
      /* session may have been archived while this view is still mounted */
    }
  }
  return undefined
}

function brief(state) {
  const { logs: _logs, ...rest } = state
  return rest
}

function toolText(value) {
  return [{ type: 'text', text: JSON.stringify(value, null, 2) }]
}

function registerTool(ctx, definition) {
  ctx.effect(() => ctx.tools.register(definition))
}

export function apply(ctx) {
  ctx.effect(() =>
    ctx.connection.fetch.register({
      path: `${ROUTE}/state`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async (request) => {
        const url = new URL(request.url, 'http://localhost')
        const workspace = workspaceFrom(ctx, url.searchParams.get('session'), url.searchParams.get('workspace'))
        if (!workspace) return json({ ok: false, error: '找不到当前会话的工作区' }, 404)
        const selected = url.searchParams.get('selected') || undefined
        return json(getState(workspace, selected))
      },
    }),
  )

  ctx.effect(() =>
    ctx.connection.fetch.register({
      path: `${ROUTE}/action`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        let body
        try {
          body = await request.json()
        } catch {
          return json({ ok: false, error: '请求体不是合法 JSON' }, 400)
        }
        const workspace = workspaceFrom(ctx, body?.sessionId, body?.workspace)
        if (!workspace) return json({ ok: false, error: '找不到当前会话的工作区' }, 404)
        const action = String(body?.action ?? '')
        const id = typeof body?.serviceId === 'string' ? body.serviceId : ''
        try {
          if (action === 'refresh') {
            invalidate(workspace)
            return json({ ok: true, state: getState(workspace, id || undefined) })
          }
          if (action === 'groups.save') {
            if (!Array.isArray(body?.groups)) return json({ ok: false, error: 'groups 必须是数组' }, 400)
            const saved = saveGroups(workspace, body.groups)
            return json({ ok: true, groups: saved, state: getState(workspace, id || undefined) })
          }
          if (action === 'settings.save') {
            const saved = saveToolchainSettings(workspace, body?.settings)
            return json({ ok: true, settings: saved, state: getState(workspace, id || undefined) })
          }
          if (!id) return json({ ok: false, error: '缺少 serviceId' }, 400)
          let result
          if (action === 'start') result = await startService(workspace, id)
          else if (action === 'debug') result = await startService(workspace, id, { debug: true })
          else if (action === 'stop') result = await stopService(workspace, id)
          else if (action === 'restart') result = await restartService(workspace, id)
          else return json({ ok: false, error: `未知操作：${action}` }, 400)
          return json({
            ok: result.ok !== false,
            error: result.error,
            state: getState(workspace, id),
          })
        } catch (error) {
          return json(
            {
              ok: false,
              error: error instanceof Error ? error.message : String(error),
              state: getState(workspace, id || undefined),
            },
            500,
          )
        }
      },
    }),
  )

  registerTool(ctx, {
    name: 'java_console_list',
    description:
      'List the Spring Boot services discovered by SpringDock in a DSH workspace. ' +
      'Shows module path, Spring Boot port, profile and current runtime status. Does not start anything.',
    parameters: {
      type: 'object',
      properties: {
        workspace: {
          type: 'string',
          description: 'absolute workspace path; omit to use this session cwd',
        },
      },
      additionalProperties: false,
    },
    output: { schema: { type: 'object' }, render: (_args, value) => toolText(value) },
    async execute(args, exec) {
      const workspace = workspaceFrom(ctx, exec?.agent?.id, args?.workspace)
      if (!workspace) throw new Error('没有可用的工作区：请传入 workspace')
      const state = getState(workspace)
      return {
        ok: true,
        workspace: state.workspace,
        projectRoot: state.projectRoot,
        projectName: state.projectName,
        groups: state.groups,
        groupsPersisted: state.groupsPersisted === true,
        services: state.services.map((service) => ({
          id: service.id,
          name: service.name,
          port: service.port,
          moduleDir: service.moduleDirRel,
          status: service.status,
          pid: service.pid,
          error: service.error,
          debug: service.debug === true,
          debugPort: service.debugPort ?? null,
        })),
        toolchain: state.toolchain,
      }
    },
  })

  registerTool(ctx, {
    name: 'java_console_start',
    description:
      'Start a discovered Spring Boot service with SpringDock. ' +
      'The plugin runs a Maven reactor build, launches the resulting fat JAR with the detected JDK, ' +
      'and captures its logs. Returns immediately with queued/building status; use java_console_logs ' +
      'or java_console_list to inspect progress. Refuses to start when the configured port is already in use.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'service id or application simple name, e.g. RuoYiGenApplication' },
        debug: {
          type: 'boolean',
          description: 'start with JDWP debug agent enabled; the service reports its debugPort in state',
        },
        workspace: {
          type: 'string',
          description: 'absolute workspace path; omit to use this session cwd',
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
    output: { schema: { type: 'object' }, render: (_args, value) => toolText(value) },
    async execute(args, exec) {
      const workspace = workspaceFrom(ctx, exec?.agent?.id, args?.workspace)
      if (!workspace) throw new Error('没有可用的工作区：请传入 workspace')
      const state0 = getState(workspace, args?.id)
      const svc = state0.services.find((item) => item.id === args?.id || item.name === args?.id)
      if (!svc) throw new Error('未找到该服务，请先调用 java_console_list 查看准确 id')
      const result = await startService(workspace, svc.id, { debug: args?.debug === true })
      const state = getState(workspace, svc.id)
      return { ok: result.ok !== false, error: result.error || '', state: brief(state) }
    },
  })

  registerTool(ctx, {
    name: 'java_console_stop',
    description:
      'Stop a running or building service that was started by SpringDock. ' +
      'Only touches the JVM or Maven process owned by this plugin; it never kills processes merely by port.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'service id or application simple name' },
        workspace: {
          type: 'string',
          description: 'absolute workspace path; omit to use this session cwd',
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
    output: { schema: { type: 'object' }, render: (_args, value) => toolText(value) },
    async execute(args, exec) {
      const workspace = workspaceFrom(ctx, exec?.agent?.id, args?.workspace)
      if (!workspace) throw new Error('没有可用的工作区：请传入 workspace')
      const state0 = getState(workspace, args?.id)
      const svc = state0.services.find((item) => item.id === args?.id || item.name === args?.id)
      if (!svc) throw new Error('未找到该服务')
      const result = await stopService(workspace, svc.id)
      return { ok: result.ok !== false, error: result.error || '', state: brief(getState(workspace, svc.id)) }
    },
  })

  registerTool(ctx, {
    name: 'java_console_logs',
    description:
      'Read recent captured logs of a SpringDock service (including a persisted previous run after a plugin reload).',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'service id or application simple name' },
        tail: { type: 'integer', description: 'number of trailing lines, default 120, max 400' },
        workspace: {
          type: 'string',
          description: 'absolute workspace path; omit to use this session cwd',
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
    output: { schema: { type: 'object' }, render: (_args, value) => toolText(value) },
    async execute(args, exec) {
      const workspace = workspaceFrom(ctx, exec?.agent?.id, args?.workspace)
      if (!workspace) throw new Error('没有可用的工作区：请传入 workspace')
      const lookup = getState(workspace, args?.id)
      const svc = lookup.services.find((item) => item.id === args?.id || item.name === args?.id)
      if (!svc) throw new Error('未找到该服务')
      const state = getState(workspace, svc.id)
      const n = Math.max(1, Math.min(400, Number(args?.tail) || 120))
      return {
        ok: true,
        service: state.services.find((item) => item.id === svc.id) || svc,
        logFile: state.logFile,
        totalLines: state.logs.length,
        lines: state.logs.slice(-n),
      }
    },
  })

  ctx.effect(() => () => {
    disposeAll()
  })
}
