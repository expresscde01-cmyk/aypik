import { Award, Bell, Check, Gift, Heart, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { FounderPrivilegeHighlight } from '@/components/FounderPrivilegeHighlight';
import { FounderBadge, PremiumBadge } from '@/components/membership/Badges';
import { BoostPurchaseCard } from '@/components/membership/BoostPurchaseCard';
import { SoftPremiumBanner } from '@/components/membership/SoftPremium';
import { OfferSummaryCards } from '@/components/membership/OfferSummaryCards';
import {
  OfferConversionCard,
  GeoReachAddonCard,
  type AddonHighlightOffer,
} from '@/components/membership/OfferConversionCard';
import { canBuyBoost } from '@/lib/offerAccess';
import { cancelPremiumSubscription } from '@/lib/payments';
import type { HighlightOffer } from '@/lib/conversionNav';
import {
  FOUNDER_MAX_SLOTS,
  SITE_FREE_MODE,
  founderAfter6MonthsBody,
  founderBenefitBoostFirstMonth,
  founderBenefitNoCard,
  founderBenefitUnlimitedLikes,
  founderOfferClosedShort,
  founderSlotsSubtitle,
  isFounderOffer,
  offerShortName,
} from '@/lib/founderCopy';
import { useTranslation } from 'react-i18next';
import {
  daysUntil,
  formatPremiumPriceLabel,
  isFounderAvailable,
  isFounderPeriodActive,
  type MembershipStatus,
} from '@/lib/membership';

const ADDON_OFFERS: AddonHighlightOffer[] = ['visibility'];

function FounderActiveBanner({
  status,
  onActivate,
  activating = false,
  exhausted = false,
  statusKnown = true,
}: {
  status: MembershipStatus;
  onActivate?: () => void;
  activating?: boolean;
  exhausted?: boolean;
  /** Faux tant que le statut du compte n’est pas lu : pas de badge « Offre limitée » par défaut. */
  statusKnown?: boolean;
}) {
  const { t } = useTranslation();
  const showCta = !exhausted && Boolean(onActivate);

  if (exhausted) {
    return (
      <div
        aria-disabled="true"
        className="relative overflow-hidden rounded-3xl border-2 border-gray-200 bg-gradient-to-br from-gray-100 via-gray-50 to-gray-100 opacity-60 grayscale"
      >
        <div className="relative p-5 sm:p-6 space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-200/90 px-3 py-1 text-xs font-bold uppercase tracking-wide text-gray-600 border border-gray-300/80">
            <Gift className="w-3.5 h-3.5" />
            {t('membership.offerExhausted')}
          </span>
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-700 tracking-tight leading-tight">
              {t('common.offer.memberFondateur')}
            </h2>
            <p className="mt-2 text-sm sm:text-base font-medium text-gray-500 leading-snug">
              {SITE_FREE_MODE
                ? founderOfferClosedShort()
                : t('membership.founderSlotsTakenPaid', { maxSlots: FOUNDER_MAX_SLOTS })}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="founder-member-card relative overflow-hidden rounded-3xl">
      <div className="founder-member-card-sky">
        <div className="founder-member-card-veil" aria-hidden />
        <div className="relative p-5 sm:p-6 space-y-4">
          {(statusKnown || status.is_founder || status.has_premium) && (
            <div className="flex flex-wrap items-center gap-2">
              {statusKnown &&
                (status.is_founder ? (
                  <span className="founder-offer-badge founder-offer-badge--confirmed inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide">
                    <Check className="w-3.5 h-3.5" />
                    {t('membership.founderStatusConfirmed')}
                  </span>
                ) : (
                  <span className="founder-offer-badge inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide">
                    <Gift className="w-3.5 h-3.5" />
                    {t('landing.founderBadge')}
                  </span>
                ))}
              {status.is_founder && (
                <FounderBadge number={status.founder_number} />
              )}
              {status.has_premium && <PremiumBadge />}
            </div>
          )}
          {status.has_premium ? (
            <p className="founder-member-card-note text-xs font-medium leading-snug">
              {t('membership.founderPremiumMonths')}
            </p>
          ) : null}

          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-aypik-navy tracking-tight leading-tight">
              {t('common.offer.memberFondateur')}
            </h2>
            <p className="mt-2 text-base sm:text-lg font-semibold text-aypik-navy/90 leading-snug">
              {founderSlotsSubtitle()}
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white px-5 sm:px-6 pt-4 pb-5 sm:pb-6 space-y-4">
        <ul className="space-y-2">
          {[
            founderBenefitNoCard(),
            founderBenefitUnlimitedLikes(),
            founderBenefitBoostFirstMonth(),
          ].map((item) => (
            <li
              key={item}
              className="flex items-start gap-2.5 text-sm sm:text-base font-medium text-aypik-navy"
            >
              <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-white/80">
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              </span>
              {item}
            </li>
          ))}
        </ul>
        <p className="founder-member-privilege rounded-xl px-3 py-2.5 text-sm sm:text-base font-normal text-aypik-navy leading-snug shadow-sm">
          <FounderPrivilegeHighlight />
        </p>

        {showCta && (
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onActivate}
              disabled={activating}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-700 text-white text-sm sm:text-base font-bold shadow-lg shadow-emerald-900/35 ring-2 ring-white/70 hover:bg-emerald-800 hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:scale-100"
            >
              {activating ? t('membership.activating') : t('membership.activateFounder')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function FreemiumClaimCard({
  onActivate,
  activating = false,
  primary = false,
}: {
  onActivate: () => void;
  activating?: boolean;
  primary?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div
      className={
        primary
          ? 'rounded-2xl border border-aypik-border bg-white overflow-hidden shadow-sm shadow-aypik-navy/5'
          : 'rounded-2xl border border-gray-200 bg-white overflow-hidden'
      }
    >
      <div
        className={
          primary
            ? 'surface-primary px-4 py-3 text-white'
            : 'bg-gray-100 px-4 py-3 border-b border-gray-200'
        }
      >
        <p
          className={
            primary
              ? 'text-xs font-medium text-white/90'
              : 'text-xs font-medium text-gray-500'
          }
        >
          {t('landing.freemiumTitle')}
        </p>
        <p
          className={
            primary
              ? 'text-lg font-bold tracking-tight mt-0.5'
              : 'text-lg font-bold tracking-tight text-gray-800 mt-0.5'
          }
        >
          {t('membership.free')}
        </p>
      </div>
      <div className="p-4 space-y-3">
        <p className="text-xs text-gray-600 leading-relaxed">
          {t('membership.freemiumAccess')}
        </p>
        <button
          type="button"
          onClick={onActivate}
          disabled={activating}
          className={
            primary
              ? 'w-full py-2.5 btn-primary text-sm disabled:opacity-60'
              : 'w-full py-2.5 btn-secondary text-sm disabled:opacity-60'
          }
        >
          <span>
            {activating ? t('membership.activating') : t('membership.continueFreemium')}
          </span>
        </button>
      </div>
    </div>
  );
}

function OptionalPremiumNote({
  months,
  price,
}: {
  months: number;
  price: string;
}) {
  const { t } = useTranslation();
  if (SITE_FREE_MODE) return null;

  return (
    <div className="rounded-2xl border border-gray-200 bg-gray-50/80 p-4">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-white border border-gray-200 flex items-center justify-center flex-shrink-0">
          <Sparkles className="w-4 h-4 text-gray-400" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-700">
            {t('membership.afterMonthsTitle', { months })}
          </p>
          <p className="text-xs text-gray-500 mt-1 leading-relaxed">
            {founderAfter6MonthsBody(price)}
          </p>
        </div>
      </div>
    </div>
  );
}

export function MembershipPanel({
  status,
  onPurchaseBoost,
  onRefresh,
  onClaimFounder,
  onClaimFreemium,
  claimingOffer = false,
  /** Tunnel inscription : choix d’offre obligatoire avant le profil */
  signupGate = false,
  /** Offre à mettre en avant (renvoi depuis un élément grisé, section 3 ter) */
  highlightedOffer = null,
  /** Faux pendant la lecture du statut : le badge d’offre n’est pas encore affiché. */
  statusKnown = true,
}: {
  status: MembershipStatus;
  onPurchaseBoost: () => Promise<string | null>;
  onRefresh?: () => void;
  onClaimFounder?: () => void;
  onClaimFreemium?: () => void;
  claimingOffer?: boolean;
  signupGate?: boolean;
  highlightedOffer?: HighlightOffer | null;
  statusKnown?: boolean;
}) {
  const { t } = useTranslation();
  const [canceling, setCanceling] = useState(false);
  const [cancelMsg, setCancelMsg] = useState<string | null>(null);
  const daysLeft = daysUntil(status.founder_premium_until);
  const priceLabel = formatPremiumPriceLabel(
    status.premium_price_cents,
    status.premium_currency,
    status.premium_interval
  );
  const periodActive = isFounderPeriodActive(status);
  const founderAvailable = isFounderAvailable(status);
  const offerChosen = status.membership_linked;

  const showFounderActive =
    (founderAvailable && !status.is_founder) ||
    (status.is_founder && periodActive);
  const showFounderExhausted =
    signupGate && !founderAvailable && !status.is_founder;
  const showFounderCta =
    signupGate &&
    !offerChosen &&
    founderAvailable &&
    Boolean(onClaimFounder);

  const founderExpiringSoon =
    periodActive &&
    daysLeft !== null &&
    daysLeft <= 14 &&
    daysLeft > 0;

  const founderExpired =
    status.is_founder && !periodActive && !status.has_premium;

  const canCancelPaid =
    !periodActive &&
    (status.plan === 'basique' ||
      status.plan === 'essentiel' ||
      status.plan === 'confort' ||
      status.plan === 'premium');

  const activeAddons = ADDON_OFFERS.filter((addon) => {
    if (addon === 'visibility') return Boolean(status.visibilite_until);
    if (addon === 'francophone') return Boolean(status.francophone_until);
    return Boolean(status.international_until);
  });

  const premiumLockedByFounder = founderAvailable && !offerChosen;
  const showPaidPremiumActive =
    status.has_premium && !periodActive && !premiumLockedByFounder;
  const showPremiumOffer =
    !showPaidPremiumActive &&
    (premiumLockedByFounder || !status.has_premium || founderExpired);

  const showFreemiumClaim =
    signupGate &&
    !offerChosen &&
    !founderAvailable &&
    Boolean(onClaimFreemium);

  const handleCancelAddon = async (addon: AddonHighlightOffer) => {
    if (!window.confirm(t('membership.cancelConfirm'))) return;
    setCanceling(true);
    setCancelMsg(null);
    const target = addon === 'visibility' ? 'visibilite' : addon;
    const err = await cancelPremiumSubscription(target);
    setCanceling(false);
    if (err) {
      setCancelMsg(err);
      return;
    }
    setCancelMsg(t('membership.cancelDone'));
    onRefresh?.();
  };

  const handleCancel = async () => {
    if (
      !window.confirm(
        t('membership.cancelConfirm')
      )
    ) {
      return;
    }
    setCanceling(true);
    setCancelMsg(null);
    const err = await cancelPremiumSubscription();
    setCanceling(false);
    if (err) {
      setCancelMsg(err);
      return;
    }
    setCancelMsg(t('membership.cancelDone'));
    onRefresh?.();
  };

  if (signupGate && !offerChosen && SITE_FREE_MODE) {
    return (
      <div className="rounded-2xl border border-aypik-border bg-white/80 p-4 text-center">
        <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-aypik-banner-bg text-aypik-navy mb-2">
          <Heart className="w-5 h-5" />
        </div>
        <h2 className="text-lg font-bold text-gray-900 tracking-tight">
          {founderAvailable
            ? t('membership.founderAutomaticTitle')
            : t('membership.founderFullTitle')}
        </h2>
        <p className="text-sm text-gray-500 mt-1 leading-relaxed">
          {founderAvailable
            ? t('membership.founderAutomaticBody')
            : t('membership.founderFullBody')}
        </p>
      </div>
    );
  }

  if (signupGate && !offerChosen) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-aypik-border bg-white/80 p-4 text-center">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-aypik-banner-bg text-aypik-navy mb-2">
            <Heart className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-bold text-gray-900 tracking-tight">
            {t('membership.yourPlan')}
          </h2>
          <p className="text-sm text-gray-500 mt-1 leading-relaxed">
            {founderAvailable
              ? t('membership.founderIntro')
              : SITE_FREE_MODE
                ? founderOfferClosedShort()
                : t('membership.founderSlotsTakenPaid', {
                    maxSlots: FOUNDER_MAX_SLOTS,
                  })}
          </p>
        </div>

        {showFounderActive && (
          <FounderActiveBanner
            status={status}
            onActivate={showFounderCta ? onClaimFounder : undefined}
            activating={claimingOffer}
            statusKnown={statusKnown}
          />
        )}

        {showFounderExhausted && (
          <>
            <FounderActiveBanner status={status} exhausted />
            {showFreemiumClaim && (
              <FreemiumClaimCard
                onActivate={onClaimFreemium!}
                activating={claimingOffer}
                primary
              />
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {signupGate && offerChosen && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-start gap-2">
          <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-emerald-900 leading-relaxed">
            {t('membership.offerActivated', {
              offer: isFounderOffer(status)
                ? t('common.offer.memberFondateur')
                : offerShortName(status),
            })}
          </p>
        </div>
      )}

      {showFounderActive && (
        <FounderActiveBanner
          status={status}
          activating={false}
          statusKnown={statusKnown}
        />
      )}

      {!SITE_FREE_MODE && founderExpiringSoon && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
          <Bell className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-amber-900">
              {t('membership.founderEndingTitle')}
            </p>
            <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
              {t('membership.founderDaysLeft', {
                count: daysLeft!,
                months: status.founder_premium_months,
                price: priceLabel,
              })}
            </p>
          </div>
        </div>
      )}

      {!SITE_FREE_MODE && periodActive && (
        <OptionalPremiumNote months={status.founder_premium_months} price={priceLabel} />
      )}

      <div className="space-y-3 pt-1">
        {!signupGate && !SITE_FREE_MODE && (
          <p className="text-sm font-bold uppercase tracking-wide text-gray-800 px-0.5">
            {t('membership.offers')}
          </p>
        )}

        {!SITE_FREE_MODE && showPremiumOffer && !signupGate && (
          <OfferSummaryCards
            status={status}
            onRefresh={onRefresh}
            highlighted={
              highlightedOffer === 'basique'
                ? 'basique'
                : highlightedOffer === 'simplifie'
                  ? 'essentiel'
                  : highlightedOffer === 'detaille'
                    ? 'confort'
                    : highlightedOffer === 'premium'
                      ? 'premium'
                      : null
            }
          />
        )}

        {!SITE_FREE_MODE && showPremiumOffer && !signupGate && (
          <div className="space-y-2 pt-1">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-500 px-0.5">
              {t('membership.addonsTitle')}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {ADDON_OFFERS.map((addon) => (
                <OfferConversionCard
                  key={addon}
                  offer={addon}
                  status={status}
                  onPaymentSuccess={onRefresh}
                  highlighted={highlightedOffer === addon}
                />
              ))}
              {status.plan !== 'premium' &&
                !status.has_international_access &&
                !status.international_until && (
                  <GeoReachAddonCard
                    status={status}
                    onPaymentSuccess={onRefresh}
                    highlighted={
                      highlightedOffer === 'francophone' ||
                      highlightedOffer === 'international'
                    }
                  />
                )}
            </div>
          </div>
        )}

        {showPaidPremiumActive && !SITE_FREE_MODE && (
          <SoftPremiumBanner
            title={t('membership.premiumActive', { offer: offerShortName(status) })}
            description={t('membership.premiumBenefits')}
            priceLabel={
              SITE_FREE_MODE
                ? undefined
                : status.plan === 'premium'
                  ? formatPremiumPriceLabel(
                      status.premium_price_cents,
                      status.premium_currency,
                      status.premium_interval
                    )
                  : priceLabel
            }
          />
        )}

        {canCancelPaid && !SITE_FREE_MODE && (
          <div className="rounded-2xl border border-gray-200 bg-white p-4 space-y-2">
            <p className="text-sm font-semibold text-gray-900">
              {t('membership.manageSub')}
            </p>
            <p className="text-xs text-gray-500 leading-relaxed">
              {t('membership.cancelHint')}
            </p>
            <button
              type="button"
              onClick={handleCancel}
              disabled={canceling}
              className="w-full py-2.5 btn-secondary text-sm disabled:opacity-60"
            >
              {canceling ? t('membership.canceling') : t('membership.cancelPremium')}
            </button>
            {cancelMsg && (
              <p className="text-xs text-center text-gray-600">{cancelMsg}</p>
            )}
          </div>
        )}

        {!SITE_FREE_MODE && activeAddons.length > 0 && (
          <div className="rounded-2xl border border-gray-200 bg-white p-4 space-y-2">
            <p className="text-sm font-semibold text-gray-900">
              {t('membership.manageAddons')}
            </p>
            {activeAddons.map((addon) => (
              <div
                key={addon}
                className="flex items-center justify-between gap-3 py-1"
              >
                <span className="text-xs text-gray-600">
                  {t(
                    addon === 'visibility'
                      ? 'common.offer.shortVisibilite'
                      : addon === 'francophone'
                        ? 'common.offer.shortFrancophone'
                        : 'common.offer.shortInternational'
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCancelAddon(addon)}
                  disabled={canceling}
                  className="py-1.5 px-3 btn-secondary text-xs disabled:opacity-60"
                >
                  {canceling ? t('membership.canceling') : t('membership.cancelAddon')}
                </button>
              </div>
            ))}
            {cancelMsg && (
              <p className="text-xs text-center text-gray-600">{cancelMsg}</p>
            )}
          </div>
        )}

        {status.is_founder && !periodActive && (
          <div className="rounded-2xl border border-amber-100 bg-amber-50/40 p-3 flex items-start gap-2">
            <Award className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-amber-900 leading-relaxed">
              {t('membership.founderBadgeVisible', {
                number:
                  typeof status.founder_number === 'number'
                    ? ` #${status.founder_number}`
                    : '',
              })}
            </p>
          </div>
        )}

        {!signupGate && !SITE_FREE_MODE && (canBuyBoost(status) || status.founder_boosts_remaining > 0 || status.premium_boosts_remaining > 0) && (
          <BoostPurchaseCard
            hasBoost={status.has_boost}
            boostEndsAt={status.boost_ends_at}
            founderBoostsRemaining={status.founder_boosts_remaining}
            premiumBoostsRemaining={status.premium_boosts_remaining}
            premiumUntil={status.premium_until}
            isFounder={status.is_founder}
            onPurchase={onPurchaseBoost}
            paymentVisible
          />
        )}
      </div>
    </div>
  );
}
