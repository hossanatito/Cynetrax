/** Pages that stand in the way: CAPTCHA, login and error pages. Conservative on purpose. */
import { isHidden, textOf } from './dom';

const CHALLENGE_TITLE =
  /^(just a moment|attention required|one moment,? please|security check|robot check|bot check|human verification|verify(ing)? (that )?you are (a )?human|are you (a )?(human|robot)|ddos-guard|pardon our interruption|captcha)/i;
const CHALLENGE_TEXT =
  /(verify(ing)?|confirm|prove|make sure|ensure)( that)? you(['’]re| are) (a )?(human|not a (ro)?bot)|checking (if the site connection is secure|your browser)|unusual traffic from your|are you a robot|i['’]?m not a robot|complete the (security check|captcha)|press (&|and) hold|enable javascript and cookies to continue/i;
const CHALLENGE_PARTS =
  '#challenge-form, #challenge-running, #challenge-stage, #cf-challenge-running, #px-captcha, iframe[src*="captcha-delivery.com"]';
// The small badge of invisible reCAPTCHA sits on many normal pages, so it is not listed.
const WIDGETS =
  '.g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="recaptcha/api2/anchor"], iframe[src*="recaptcha/enterprise/anchor"], iframe[src*="hcaptcha.com"], iframe[src*="challenges.cloudflare.com"]';

const LOGIN =
  /\b(log ?in|sign ?in|log ?on|anmelden|einloggen|connexion|se connecter|iniciar sesi[oó]n|acceder|entrar|accedi|inloggen|aanmelden)\b/i;

const ERROR_PHRASE =
  /\b(page not found|not found|access denied|permission denied|forbidden|too many requests|rate limit(ed)?|bad gateway|service (temporarily )?unavailable|internal server error|gateway time-?out|temporarily unavailable|server error)\b/i;
// "404", "Error 404", "404 - Oops", but not "500 Days of Summer".
const ERROR_CODE = /^(error|http|status)?[\s:#]*(400|401|403|404|408|410|429|500|502|503|504|52\d)(\s*($|[-–—:|.!])|\s+error\b)/i;

export function detectBlock(doc: Document): 'captcha' | 'login' | 'error-page' | null {
  const body = doc.body;
  if (!body) return null;
  const text = textOf(body);
  const links = body.querySelectorAll('a[href]').length;
  const title = (doc.title ?? '').trim();
  const headings = Array.from(body.querySelectorAll('h1'), textOf);

  const small = text.length < 1500 && links < 20;
  if (small) {
    if (CHALLENGE_TITLE.test(title) || headings.some((h) => CHALLENGE_TITLE.test(h))) return 'captcha';
    if (body.querySelector(CHALLENGE_PARTS)) return 'captcha';
    const widget = body.querySelector(WIDGETS) !== null;
    const ownForm = Array.from(body.querySelectorAll('textarea, input[type="email"], input[type="password"]')).some((e) => !isHidden(e));
    if (!ownForm && CHALLENGE_TEXT.test(text) && (widget || text.length < 800)) return 'captcha';
    if (!ownForm && widget && text.length < 300) return 'captcha';
  }

  const password = Array.from(body.querySelectorAll('input[type="password"]')).some((e) => !isHidden(e));
  if (password) {
    const named = [title, ...headings].some((t) => LOGIN.test(t)) || /\/(log-?in|sign-?in|auth)\b/i.test(doc.URL);
    if (named && text.length < 2500 && links < 60) return 'login';
    if (text.length < 500 && links < 15) return 'login';
  }

  const bad = (t: string) => t.length < 90 && (ERROR_PHRASE.test(t) || ERROR_CODE.test(t));
  if (text.length < 800 && links < 40 && (bad(title) || headings.some(bad))) return 'error-page';
  if (text.length < 200 && links < 5 && bad(text)) return 'error-page';
  return null;
}
