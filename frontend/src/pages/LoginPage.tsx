import {LanguageSwitcher} from "../components/LanguageSwitcher";
import {t} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import { ArrowLeft, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Brand } from "../components/Brand";
import { useAuth } from "../lib/auth";
import { navigate, useLocation } from "../lib/router";

export function LoginPage() {
  const { authenticated, login, discordEnabled, loading } = useAuth();
  const {search} = useLocation();
  const discordError = new URLSearchParams(search).get("discord");
  const [localSignIn, setLocalSignIn] = useState(false);
  const localVisible = !discordEnabled || localSignIn;
  const [password, setPassword] = useState("");
  const [username,setUsername]=useState("");
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (authenticated) navigate("/");
  }, [authenticated]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(password,username.trim()||undefined);
      navigate("/");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page login-theme">
      <section className="login-panel" aria-labelledby="login-heading">
        <Brand />
        <LanguageSwitcher/>
        <div className="login-panel__rule" />
        
        <div className="login-panel__copy">
          <h1 id="login-heading">{t("Sign in")}</h1>
          <p>{t(discordEnabled && !localSignIn ? "Alliance members can sign in with Discord to view statistics." :
            "Use your personal username and password, or leave the username empty for owner or shared member access.")}</p>
        </div>
        {discordError && !localSignIn && <div className="form-message form-message--error" role="alert">
          {t(discordError === "not_member" ? "This Discord account is not a member of the alliance server." :
            discordError === "unavailable" ? "Discord sign-in is unavailable. Try again later." :
            "Discord sign-in did not finish. Please try again.")}
        </div>}
        {!loading && discordEnabled && !localSignIn && <div className="login-form">
          <a className="button button--primary button--large" href="/api/v1/auth/discord/start">{t("Sign in with Discord")}</a>
          <button type="button" className="button button--large" onClick={()=>setLocalSignIn(true)}>{t("Officer sign-in")}</button>
        </div>}
        {!loading && localVisible && <form onSubmit={submit} className="login-form">
          <label htmlFor="username">{t("Username (personal account)")}</label>
          <input id="username" value={username} onChange={event=>setUsername(event.target.value)} autoComplete="username" maxLength={32} placeholder={t("Optional for shared access")} />
          <label htmlFor="password">{t("Password")}</label>
          <div className="password-field">
            <input
              id="password"
              type={visible ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              aria-invalid={Boolean(error)}
              aria-describedby={error?"login-error":undefined}
              autoFocus
            />
            <button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? t("Hide password") : t("Show password")}>
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
          {error && <div id="login-error" className="form-message form-message--error" role="alert">{displayError(error)}</div>}
          <button className="button button--primary button--large" type="submit" disabled={submitting}>
            {submitting ? t("Signing in…") : t("Sign in")}
          </button>
        </form>}
        {discordEnabled && localSignIn && <button type="button" className="back-link" onClick={()=>{setLocalSignIn(false);setPassword("");setError("")}}>{t("Back to sign-in options")}</button>}
        <button className="back-link" onClick={() => navigate("/")}><ArrowLeft size={16} />{t("Return to overview")}</button>
        <div className="login-security"><LockKeyhole size={16} aria-hidden="true"/>{t("Protected by server-side sessions and CSRF validation.")}</div>
      </section>
    </main>
  );
}
