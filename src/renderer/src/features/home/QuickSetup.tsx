import { Sparkles } from 'lucide-react'
import { useSettings } from '../../stores/settingsStore'
import { Panel, PanelHeader } from '../../components/ui/Panel'
import { ExternalLinkText, SecretField } from '../settings/common'

/**
 * Configuración en un paso: al pegar una clave, EDWARD activa automáticamente
 * lo que esa clave permite (chat, reconocimiento de voz o voz natural).
 */
export function QuickSetup() {
  const provider = useSettings((s) => s.settings.ai.provider)
  const tts = useSettings((s) => s.settings.voice.ttsEngine)
  if (provider !== 'none' && tts === 'elevenlabs') return null
  return (
    <Panel data-testid="quick-setup">
      <PanelHeader icon={<Sparkles size={17} />} title="Configuración rápida" subtitle="Pega tu clave y Eduardo se configura solo" />
      <div className="divide-y divide-[rgb(var(--border-rgb)/0.07)] px-5 pb-3">
        {provider === 'none' && (
          <SecretField
            secretKey="groq_api_key"
            label="Groq — chat y voz"
            placeholder="gsk_…"
            help={
              <>
                Activa a la vez el chat con IA y el reconocimiento de voz. Gratis en <ExternalLinkText href="https://console.groq.com/keys">console.groq.com</ExternalLinkText>.
              </>
            }
          />
        )}
        {tts !== 'elevenlabs' && (
          <SecretField
            secretKey="elevenlabs_api_key"
            label="ElevenLabs — voz natural (opcional)"
            placeholder="sk_…"
            help={
              <>
                Una voz humana en lugar de la robótica de Windows. Gratis en <ExternalLinkText href="https://elevenlabs.io/app/settings/api-keys">elevenlabs.io</ExternalLinkText>.
              </>
            }
          />
        )}
      </div>
    </Panel>
  )
}
