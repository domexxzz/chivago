/**
 * Console page bodies.
 *
 * Every page takes a `Locale`. Nothing here holds a hard-coded user-facing
 * string - all copy comes from i18n.ts, and everything a VOLUNTEER will read
 * (the rejection reasons) comes from @chivago/core so it stays with the app copy.
 */

import { REJECTION_REASONS, REJECTION_REASON_KEYS, weighsRubbish } from '@chivago/core';
import { esc, html, layout, raw, type Raw } from './html.ts';
import {
  formatDateTime, formatNumber, formatWaiting, t, tf, type Locale,
} from './i18n.ts';
import type { DecidedItem, ReviewCheck, ReviewItem, ReviewPhoto } from '../review-service.ts';
import type { HostAdventureEvidence } from '../activity-verification-service.ts';

/** The quest's own Thai name and place on a Thai screen; English otherwise. */
export const questNameFor = (q: { questName: string; questNameTh: string | null }, locale: Locale): string =>
  (locale === 'th' && q.questNameTh?.trim() ? q.questNameTh : q.questName);
export const questWhereFor = (q: { questWhere: string; questWhereTh: string | null }, locale: Locale): string =>
  (locale === 'th' && q.questWhereTh?.trim() ? q.questWhereTh : q.questWhere);

/**
 * What approving actually gives, said in its own units. A quest that pays
 * EXP and no points used to read "+0 Green Points", which told a reviewer
 * their approval was worth nothing. Points name their currency; EXP is EXP.
 */
export function rewardText(
  r: { rewardPoints: number; rewardCurrency: 'trip' | 'green'; rewardExp: number }, locale: Locale,
): string {
  const parts: string[] = [];
  if (r.rewardPoints > 0) {
    parts.push(`+${formatNumber(r.rewardPoints, locale)} ${t(r.rewardCurrency === 'trip' ? 'tripPoints' : 'greenPoints', locale)}`);
  }
  if (r.rewardExp > 0) parts.push(`+${formatNumber(r.rewardExp, locale)} EXP`);
  return parts.join(' · ');
}

/**
 * The reward, in the colour of the currency it is paid in.
 *
 * Green Points printed in blue read as a different thing from the Green
 * Points the app and the ESG report show, and the whole point of that
 * currency is that it looks the same wherever it is counted. Trip Points take
 * the app's gold, darkened until it holds its own on the page.
 */
const rewardColour = (r: { rewardCurrency: 'trip' | 'green' }): string =>
  r.rewardCurrency === 'trip' ? 'var(--color-warn-700)' : 'var(--color-ok-700)';

/** Check labels are localised here; the detail sentence stays as the service wrote it. */
const CHECK_LABEL: Record<string, Parameters<typeof t>[0]> = {
  geotag: 'checkPhotoLocation',
  timing: 'checkCaptureTime',
  weight: 'checkWeight',
  walk: 'checkWalk',
  reuse: 'checkReuse',
  source: 'checkSource',
  ai: 'checkAi',
};

/** A check's name, or its key when it has none yet. */
export const checkLabel = (key: string, locale: Locale): string => (CHECK_LABEL[key] ? t(CHECK_LABEL[key], locale) : key);

/** Concern keys from the AI check, in words. An unknown key stays a key. */
function concernWords(keys: string, locale: Locale): string {
  return keys
    .split(',')
    .filter(Boolean)
    .map((k) => tf(`concern_${k}`, locale))
    .join(', ');
}

// ---------------------------------------------------------------------------

function checkRow(check: ReviewCheck, locale: Locale): Raw {
  const label = CHECK_LABEL[check.key];
  const params = check.key === 'ai' && typeof check.params.concerns === 'string'
    ? { ...check.params, concerns: concernWords(check.params.concerns, locale) }
    : check.params;
  return html`
    <div class="check">
      <span class="dot ${check.status}"></span>
      <div>
        <strong style="font-size:14px">${label ? t(label, locale) : check.key}</strong>
        <div class="muted">${tf(check.detailKey, locale, params)}</div>
      </div>
    </div>
  `;
}

/** The AI's check row and its card: what `#assist-block` holds, on the page and from the poll. */
export function assistFragment(item: ReviewItem, locale: Locale): Raw {
  const check = item.checks.find((c) => c.key === 'ai');
  return html`${check ? checkRow(check, locale) : ''}${assistCard(item, locale)}`;
}

/** The AI has been asked and has not answered yet - the only state worth waiting on. */
export const assistPending = (item: ReviewItem): boolean =>
  item.checks.some((c) => c.key === 'ai' && c.detailKey === 'aiPending');

/** Every five seconds for three minutes: past that the stale sweep has it, and a reload will. */
const ASSIST_POLL_MS = 5_000;
const ASSIST_POLL_MAX = 36;

/**
 * Swaps the AI block in place when the answer lands, without a reload - a
 * reload would throw away a note the host is halfway through typing. It
 * also moves `assistSeen`, because from then on the host has seen the
 * answer. Polls only while the tab is in view, and stops at the first answer.
 * The fragment is rendered and escaped on the server, like the page.
 */
function assistPoll(proofId: string): Raw {
  // `<` escaped so nothing in the URL can close the script element.
  const url = JSON.stringify(`/console/proof/${encodeURIComponent(proofId)}/assist`).replace(/</g, '\\u003c');
  return raw(`<script>
(function(){
  var url = ${url};
  var block = document.getElementById('assist-block');
  var seen = document.querySelector('input[name="assistSeen"]');
  var tries = 0, timer = null;
  function stop(){ if (timer) { clearInterval(timer); timer = null; } }
  function poll(){
    if (document.hidden) return;
    if (++tries > ${ASSIST_POLL_MAX}) return stop();
    fetch(url, { credentials: 'same-origin', cache: 'no-store' })
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(j){
        if (!j || j.pending || !block) return;
        block.innerHTML = j.html;
        if (seen) seen.value = j.status;
        stop();
      }).catch(function(){});
  }
  timer = setInterval(poll, ${ASSIST_POLL_MS});
})();
</script>`);
}

/**
 * The AI's opinion, in full (docs/64). Its own box, apart from the checks
 * that read numbers, and labelled as a helper's. The model's text is shown
 * in the host's language and escaped like everything else - it was written
 * by a machine that read a photo somebody else chose.
 */
function assistCard(item: ReviewItem, locale: Locale): Raw | '' {
  const a = item.assist;
  if (!a) return '';
  const tr = (k: Parameters<typeof t>[0]) => t(k, locale);
  return html`
    <section style="margin-top:16px;padding:12px 16px;border:2px dashed var(--color-neutral-400)"
      aria-label="${tr('aiCardHeading')}">
      <div class="kicker">${tr('aiCardHeading')}</div>
      <p style="margin:8px 0">${a.summary[locale]}</p>
      ${
        a.concerns.length > 0
          ? html`<p class="muted" style="margin:0 0 8px">
              ${tf('aiConcern', locale, { concerns: concernWords(a.concerns.join(','), locale) })}</p>`
          : ''
      }
      ${
        a.photos.length > 0
          ? html`<ul class="muted" style="margin:0;padding-left:20px">
              ${a.photos.map(
                (p) => html`<li>${tf('aiPhotoNote', locale, { n: p.index + 1 })}: ${p[locale]}</li>`,
              )}
            </ul>`
          : ''
      }
      ${
        a.suggestedReason
          ? html`<p style="margin:8px 0 0"><strong>${tr('aiSuggests')}:</strong>
              ${REJECTION_REASONS[a.suggestedReason][locale]}</p>`
          : ''
      }
      <p class="muted" style="margin:8px 0 0;max-width:64ch">${tr('aiCardBlurb')}</p>
    </section>
  `;
}

export function adventureReviewPage(
  locale: Locale,
  hostName: string,
  reviewer: string | null,
  items: HostAdventureEvidence[],
  csrf: string,
  pendingCount: number,
): string {
  const th = locale === 'th';
  const body = html`
    <p><a href="/console">&larr; ${th ? 'กลับคิวหลัก' : 'Back to main queue'}</a></p>
    <div style="display:flex;justify-content:space-between;gap:16px;align-items:end;flex-wrap:wrap">
      <div><div class="kicker">ADVENTURE VERIFICATION</div>
      <h2 style="margin:4px 0">${th ? 'หลักฐานจากสถานที่จริง' : 'Real-world activity evidence'}</h2>
      <p class="muted">${th ? 'อนุมัติเฉพาะกิจกรรมของสถานที่ที่คุณดูแล ระบบจะออกรางวัลหลังการยืนยันจากเซิร์ฟเวอร์เท่านั้น' : 'Approve only activities at places you manage. Rewards are issued only after server verification.'}</p></div>
      <span class="badge badge-ok">${items.length} ${th ? 'รอตรวจ' : 'pending'}</span>
    </div>
    ${items.length === 0 ? html`<div class="empty"><h4>${th ? 'ยังไม่มีหลักฐานรอตรวจ' : 'No evidence waiting'}</h4></div>` : items.map((item) => html`
      <article class="row" id="evidence-${item.id}" style="display:block;margin-top:16px">
        <div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div><div class="kicker">${th ? item.placeName.th : item.placeName.en}</div>
          <h3 style="margin:4px 0">${th ? item.nodeTitle.th : item.nodeTitle.en}</h3>
          <p class="muted" style="margin:0">${th ? 'ผู้ส่ง' : 'Submitted by'}: ${item.userDisplayName}</p></div>
          <span class="badge badge-overdue">${th ? 'รอการตรวจสอบ' : 'Pending review'}</span>
        </div>
        <div style="display:flex;gap:12px;overflow-x:auto;margin:16px 0">
          ${item.photoIds.map((photoId) => html`<a href="/console/adventure/evidence/photo/${photoId}" target="_blank" rel="noopener"><img src="/console/adventure/evidence/photo/${photoId}" alt="${th ? 'ภาพหลักฐาน' : 'Evidence photo'}" style="width:180px;height:130px;object-fit:cover;border-radius:14px;border:1px solid var(--color-border)"></a>`)}
        </div>
        <label style="display:block"><span class="muted">${th ? 'เหตุผลเมื่อปฏิเสธ' : 'Reason when rejecting'}</span>
          <input id="reason-${item.id}" maxlength="500" style="width:100%;min-height:44px;margin-top:6px" placeholder="${th ? 'ระบุสิ่งที่ต้องแก้ไข' : 'Explain what needs correction'}"></label>
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap">
          <button class="btn" data-decision="reject" data-id="${item.id}" type="button">${th ? 'ปฏิเสธ' : 'Reject'}</button>
          <button class="btn primary" data-decision="approve" data-id="${item.id}" type="button">${th ? 'อนุมัติหลักฐาน' : 'Approve evidence'}</button>
        </div>
        <p class="muted" id="status-${item.id}" aria-live="polite"></p>
      </article>
    `)}
    ${raw(`<script>
      (() => {
        const csrf = ${JSON.stringify(csrf)};
        document.querySelectorAll('[data-decision]').forEach((button) => button.addEventListener('click', async () => {
          const id = button.dataset.id;
          const approved = button.dataset.decision === 'approve';
          const status = document.getElementById('status-' + id);
          const reason = document.getElementById('reason-' + id)?.value || '';
          button.disabled = true;
          status.textContent = ${JSON.stringify(th ? 'กำลังส่งผลตรวจ…' : 'Saving decision…')};
          try {
            const response = await fetch('/console/adventure/evidence/' + encodeURIComponent(id) + '/decide', {
              method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
              body: JSON.stringify({ approved, reason }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Request failed');
            document.getElementById('evidence-' + id)?.remove();
          } catch (error) {
            status.textContent = error instanceof Error ? error.message : 'Request failed';
            button.disabled = false;
          }
        }));
      })();
    </script>`)}
  `;
  return layout({
    title: th ? 'ตรวจหลักฐาน Adventure' : 'Adventure evidence', locale, hostName, reviewer,
    signedIn: true, activeNav: 'adventure', pendingCount, path: '/console/adventure/reviews',
  }, body);
}

// ---------------------------------------------------------------------------

/** One proof picture, with how far from the site and when it was taken underneath. */
export function photoFigure(photo: ReviewPhoto, item: ReviewItem, locale: Locale): Raw {
  const tr = (k: Parameters<typeof t>[0]) => t(k, locale);
  return html`
    <figure class="photo">
      <img src="${photo.url}" alt="${tr('photosHeading')} — ${questNameFor(item, locale)}" loading="lazy">
      <figcaption>
        ${
          photo.distanceM !== null
            ? `${formatNumber(Math.round(photo.distanceM), locale)} m ${tr('fromSite')}`
            : tr('noLocation')
        }
        ${photo.takenAt ? ` · ${formatDateTime(photo.takenAt, locale)}` : ''}
        ${/* Where the figure came from. A distance read out of the
             file itself is worth more than one the app reported,
             and the reviewer is the one who should know which. */
          photo.locationFromFile ? html`<span class="src">· ${tr('readFromFile')}</span>` : ''}
      </figcaption>
    </figure>
  `;
}

/**
 * What a reviewer judges: the job, the pictures, and what the numbers say.
 * The practice page (review-practice.ts) draws its made-up jobs with this
 * same function, so what somebody learns there is the page they will meet.
 */
export function proofEvidence(item: ReviewItem, locale: Locale): Raw {
  const tr = (k: Parameters<typeof t>[0]) => t(k, locale);
  return html`
    <div class="sheet stake">
      <div>
        <div class="kicker">${tr('quest')} · <span dir="ltr">${item.questCode}</span></div>
        <h3 style="margin-top:6px">${questNameFor(item, locale)}</h3>
        <p class="muted">
          ${questWhereFor(item, locale)} · ${tr('fence')} ${formatNumber(item.geofenceRadiusM, locale)} m
        </p>
      </div>
      <div>
        <div class="stat" style="color:${rewardColour(item)}">
          ${rewardText(item, locale)}
        </div>
        <div class="kicker">${tr('pointsAtStake')}</div>
      </div>
    </div>

    <div class="grid" style="margin-top:16px">
      <div>
        <div class="kicker">${tr('submitted')}</div>
        <div style="font-weight:800;font-size:15px;margin-top:4px">
          ${formatWaiting(item.waitingHours, locale)}
        </div>
        <div class="muted">${formatDateTime(item.submittedAt, locale)}</div>
      </div>
      <div>
        <div class="kicker">${tr('volunteer')}</div>
        <div style="font-weight:800;font-size:15px;margin-top:4px" dir="ltr">${item.userId}</div>
        <div class="muted">
          ${formatNumber(item.priorApprovals, locale)} ${tr('approvedCount')} ·
          ${formatNumber(item.priorRejections, locale)} ${tr('rejectedCount')} ${tr('withYou')}
        </div>
      </div>
      ${weighsRubbish({ code: item.questCode }) || item.weightKg !== null ? html`<div>
        <div class="kicker">${tr('weightLogged')}</div>
        <div style="font-weight:800;font-size:15px;margin-top:4px">
          ${item.weightKg !== null ? `${formatNumber(item.weightKg, locale)} kg` : tr('none')}
        </div>
      </div>` : ''}
    </div>
    ${item.partyPresent.length > 0 ? html`
    <div class="grid" style="margin-top:0;border-top:0;grid-template-columns:1fr">
      <div>
        <div class="kicker">${tr('partyPresent')} · ${formatNumber(item.partyPresent.length, locale)}</div>
        <div style="font-weight:800;font-size:15px;margin-top:4px">${item.partyPresent.map((n) => esc(n)).join(' · ')}</div>
        <div class="muted">${tr('partyPaysAll')}</div>
      </div>
    </div>` : ''}

    <h4 style="margin-top:20px">${tr('photosHeading')}</h4>
    ${
      item.photos.length === 0
        ? html`<p class="muted">${tr('noPhotos')}</p>`
        : html`<div class="photos">
            ${item.photos.map((photo) => photoFigure(photo, item, locale))}
          </div>`
    }

    <section class="sheet">
      <h4>${tr('automaticChecks')}</h4>
      <p class="muted" style="max-width:64ch">${tr('checksBlurb')}</p>
      ${item.checks.filter((c) => c.key !== 'ai').map((c) => checkRow(c, locale))}
    </section>
  `;
}

/** The reasons, the note and the two buttons. Inside a form that says where they go. */
export function decisionFields(item: ReviewItem, locale: Locale): Raw {
  const tr = (k: Parameters<typeof t>[0]) => t(k, locale);
  return html`
    <div style="display:flex;gap:12px;align-items:center;margin-bottom:16px;flex-wrap:wrap">
      <label for="reason" class="kicker">${tr('reasonIfRejecting')}</label>
      <select id="reason" name="reason">
        <option value="">${tr('selectPlaceholder')}</option>
        ${
          // Rendered in the REVIEWER's language, stored as a KEY, and shown to
          // the volunteer in theirs. See REJECTION_REASONS in core.
          REJECTION_REASON_KEYS.map(
            (key) => html`<option value="${key}">${REJECTION_REASONS[key][locale]}</option>`,
          )
        }
      </select>
    </div>

    <label for="note" class="kicker">${tr('noteToVolunteer')}</label>
    <textarea id="note" name="note" maxlength="500"
      placeholder="${tr('notePlaceholder')}"></textarea>
    <p class="muted" style="margin-top:6px;max-width:64ch">${tr('noteNotTranslated')}</p>

    <div class="actions">
      <button class="btn btn-primary" type="submit" name="decision" value="approve"
        style="padding:12px 20px">
        ${tr('approveAndRelease')} <span>${rewardText(item, locale)}</span>
      </button>
      <button class="btn danger" type="submit" name="decision" value="reject"
        style="padding:12px 20px">
        ${tr('reject')}
      </button>
    </div>
  `;
}

export function detailPage(
  locale: Locale,
  hostName: string,
  reviewer: string | null,
  item: ReviewItem,
  pendingCount: number,
  csrf: string,
  canModerate = false,
): string {
  const tr = (k: Parameters<typeof t>[0]) => t(k, locale);
  const body = html`
    <p><a href="/console">&larr; ${tr('backToQueue')}</a></p>

    ${proofEvidence(item, locale)}
    <div id="assist-block">${assistFragment(item, locale)}</div>
    ${assistPending(item) ? assistPoll(item.proofId) : ''}

    <form class="sheet" method="post" action="/console/decide">
      <h4>${tr('decision')}</h4>
      <input type="hidden" name="csrf" value="${csrf}">
      <input type="hidden" name="proofId" value="${item.proofId}">
      <input type="hidden" name="assistSeen"
        value="${item.checks.find((c) => c.key === 'ai')?.status ?? ''}">

      ${decisionFields(item, locale)}
      <p class="muted" style="margin-top:12px">
        ${tr('approveWarning')} ${esc(hostName)}. ${tr('cannotUndo')}
      </p>
    </form>
  `;
  return layout(
    {
      title: questNameFor(item, locale), locale, hostName, reviewer,
      signedIn: true, activeNav: 'queue', pendingCount,
      path: `/console/proof/${item.proofId}`,
      canModerate,
    },
    body,
  );
}

// ---------------------------------------------------------------------------

/** What was decided, and by whom. The sample (sample.ts) shows its made-up rows with this too. */
export function decisionTable(decisions: DecidedItem[], locale: Locale): Raw {
  const tr = (k: Parameters<typeof t>[0]) => t(k, locale);
  return html`
    <h3>${tr('recentDecisions')}</h3>
    <p class="muted">${tr('recentDecisionsBlurb')}</p>
    ${
      decisions.length === 0
        ? html`<div class="empty"><p class="muted">${tr('noDecisions')}</p></div>`
        : html`<table class="table stack" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader">${tr('colQuest')}</th><th role="columnheader">${tr('colVolunteer')}</th>
                <th role="columnheader">${tr('colDecision')}</th><th role="columnheader">${tr('colReviewer')}</th><th role="columnheader">${tr('colWhen')}</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              ${decisions.map(
                (d) => html`
                  <tr role="row">
                    <td role="cell">${questNameFor(d, locale)}</td>
                    <td role="cell" data-label="${tr('colVolunteer')}"><span dir="ltr">${d.userId}</span></td>
                    <td role="cell" data-label="${tr('colDecision')}"><div style="color:${d.approved ? 'var(--color-ok-700)' : 'var(--color-accent-700)'}">
                      ${
                        d.approved
                          ? html`${tr('approved')} <span>${rewardText(d, locale)}</span>`
                          : tr('rejected')
                      }
                      ${
                        // The stored reason is a KEY, so it renders in the
                        // reviewer's language here and in the volunteer's in the app.
                        d.reasonKey
                          ? html`<div class="muted">${REJECTION_REASONS[d.reasonKey][locale]}</div>`
                          : ''
                      }
                      ${d.reviewNote ? html`<div class="muted">${d.reviewNote}</div>` : ''}
                    </div></td>
                    <td role="cell" data-label="${tr('colReviewer')}">${d.reviewedBy ?? '—'}</td>
                    <td role="cell" data-label="${tr('colWhen')}">${formatDateTime(d.reviewedAt, locale)}</td>
                  </tr>
                `,
              )}
            </tbody>
          </table>`
    }
  `;
}

export function historyPage(
  locale: Locale,
  hostName: string,
  reviewer: string | null,
  decisions: DecidedItem[],
  pendingCount: number,
  canModerate = false,
): string {
  const tr = (k: Parameters<typeof t>[0]) => t(k, locale);
  return layout(
    {
      title: tr('history'), locale, hostName, reviewer,
      signedIn: true, activeNav: 'history', pendingCount, path: '/console/history',
      canModerate,
    },
    decisionTable(decisions, locale),
  );
}

export function messagePage(
  locale: Locale,
  titleKey: Parameters<typeof t>[0],
  messageKey: Parameters<typeof t>[0],
  backHref = '/console',
  marketplaceOnly = false,
): string {
  return layout(
    { title: t(titleKey, locale), locale, path: backHref, marketplaceOnly },
    html`<h3>${t(titleKey, locale)}</h3>
      <p class="muted">${t(messageKey, locale)}</p>
      <p><a href="${backHref}">${t('back', locale)}</a></p>`,
  );
}
