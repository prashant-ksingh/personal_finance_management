import type { FileMeta } from '../files'

/** What a tab needs to show and add papers on its records. */
export interface PaperTools { files: FileMeta[]; onShow: (m: FileMeta) => void; onAdd: (recordId: string) => void }

/** Photos, screenshots and PDFs kept with a record. */
export function Papers({ title, add, files, onShow, onAdd }: { title: string; add: string; files: FileMeta[]; onShow: (m: FileMeta) => void; onAdd: () => void }) {
  return (
    <section aria-label={title.split(':')[0]}>
      <h3>{title}</h3>
      {files.length ? (
        <ul className="strip">
          {files.map((m) => (
            <li key={m.id}>
              <button type="button" className="tile" onClick={() => onShow(m)} aria-label={`Open ${m.name}`}>
                {m.thumb ? <img src={m.thumb} alt="" /> : <span className="tile-ic" aria-hidden="true">PDF</span>}
                <b>{m.name}</b>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="muted">None yet.</p>}
      <button type="button" className="ghost" onClick={onAdd}>{add}</button>
    </section>
  )
}

export const RecordPapers = ({ id, tools }: { id: string; tools?: PaperTools }) =>
  tools ? <Papers title="Papers: photos, screenshots, PDFs" add="Add papers" files={tools.files.filter((f) => f.recordId === id)} onShow={tools.onShow} onAdd={() => tools.onAdd(id)} /> : null
