import type { AgentContract } from '../../types/aether';

interface AgentsSectionProps {
  agents: AgentContract[];
}

export function AgentsSection({ agents }: AgentsSectionProps) {
  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-8 py-6 lg:py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Agent Architecture & Contracts</h1>
        <p className="text-sm text-slate-600 mt-1">
          AETHER Core coordinates specialized agents with strict responsibilities, least-privilege
          tool permissions, bounded retry caps, and explicit approval boundaries.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {agents.map((agent) => (
          <article
            key={agent.id}
            className="glass-surface rounded-2xl p-6 space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">{agent.name}</h2>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {agent.role} · <span className="font-mono text-slate-500">{agent.id}</span>
                  </div>
                </div>
                <span
                  className={`text-xs font-mono font-semibold whitespace-nowrap shrink-0 ${
                    agent.operational ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {agent.phase}
                </span>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed">{agent.description}</p>

              <div className="space-y-2 border-t border-slate-900/[0.08] pt-3">
                <div className="text-xs font-semibold text-slate-800">Responsibilities</div>
                <ul className="space-y-1 text-xs text-slate-600 list-disc list-inside">
                  {agent.responsibilities.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-900/[0.08] pt-3 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold text-slate-800">Allowed Tools</div>
                  <div className="font-mono text-[11px] text-sky-700 space-y-0.5">
                    {agent.allowedTools.map((tool) => (
                      <div key={tool}>{tool}</div>
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="font-semibold text-slate-800">Approval Required For</div>
                  <div className="text-slate-600 space-y-0.5">
                    {agent.requiresApprovalFor.map((gate) => (
                      <div key={gate}>{gate}</div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-900/[0.08] pt-3 space-y-1 text-[11px] font-mono text-slate-500">
              <div>Max retries: {agent.maxRetries}</div>
              <div className="truncate" title={agent.inputContract}>
                In: {agent.inputContract}
              </div>
              <div className="truncate" title={agent.outputContract}>
                Out: {agent.outputContract}
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
