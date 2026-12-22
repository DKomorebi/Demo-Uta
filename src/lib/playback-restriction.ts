import type { PlaybackRestriction } from "@/types/music";

export interface NeteaseSessionInfo {
  uid: string;
  nickname: string;
  vipType?: number;
}

export type NeteaseSessionState = "expired" | "unknown" | NeteaseSessionInfo | null | undefined;

export interface DetectNeteaseRestrictionInput {
  fee?: number;
  detailFee?: number;
  code?: number;
  cannotListenReason?: number | null;
  status: "preview" | "unavailable";
  loggedIn?: boolean;
  hasAccount?: boolean;
  session?: NeteaseSessionState;
  expectedUid?: string | null;
  hintVipRestricted?: boolean;
}

export interface DetectQqRestrictionInput {
  sessionState?: "valid" | "invalid" | "unknown";
  requestFailed?: boolean;
  upstreamCode?: number;
  pay?: {
    pay_play?: number;
    pay_month?: number;
    pay_album?: number;
  } | null;
  action?: {
    switch?: number;
  } | null;
  hasSession: boolean;
  loggedIn?: boolean;
  status?: "preview" | "unavailable";
}

export interface RestrictionDiagnosis {
  restriction: PlaybackRestriction;
  message: string;
}

function resolveEffectiveFee(fee?: number, detailFee?: number): number | undefined {
  if (typeof fee === "number" && Number.isFinite(fee) && fee >= 0) return fee;
  if (typeof detailFee === "number" && Number.isFinite(detailFee) && detailFee >= 0) return detailFee;
  return undefined;
}

/** 根据会话和曲目权限判断网易云歌曲只能试听或无法播放的原因。 */
export function detectNeteaseRestriction(input: DetectNeteaseRestrictionInput): RestrictionDiagnosis {
  const { status, hasAccount = false, loggedIn, session, expectedUid } = input;
  const effectiveFee = resolveEffectiveFee(input.fee, input.detailFee);
  const statusText = status === "preview" ? "仅返回试听" : "暂不可播放";

  const isSessionObject = typeof session === "object" && session !== null;
  const isUidMismatch = Boolean(isSessionObject && expectedUid && session.uid && expectedUid !== session.uid);

  const accountVip: boolean | null =
    isSessionObject && !isUidMismatch && typeof session.vipType === "number"
      ? session.vipType > 0
      : null;

  const build = (
    reason: PlaybackRestriction["reason"],
    isVipRestricted: boolean,
    message: string
  ): RestrictionDiagnosis => ({
    restriction: {
      reason,
      isVipRestricted,
      platform: "netease",
      status,
      ...(effectiveFee !== undefined ? { fee: effectiveFee } : {}),
      accountVip,
    },
    message,
  });

  // 优先提示重新绑定，避免将会话失效误判为缺少会员权限。
  if (session === "expired") {
    return build("session_expired", false, "网易云登录失效，请重新扫码绑定");
  }
  if (isUidMismatch) {
    return build("session_expired", false, "网易云账号不匹配，请重新扫码绑定");
  }

  // 单独付费的数字专辑不能按普通会员限制处理。
  if (effectiveFee === 4) {
    return build(
      "paid_album",
      false,
      status === "preview"
        ? "该曲目属于付费数字专辑，当前仅提供试听，需单独购买专辑（非普通会员曲目）"
        : "该曲目属于付费数字专辑，需单独购买专辑后播放（非普通会员曲目）"
    );
  }

  const isVipTrack = effectiveFee === 1 || input.cannotListenReason === 1 || Boolean(input.hintVipRestricted);
  if (isVipTrack) {
    if (!hasAccount) {
      const actionTip = loggedIn === false ? "请登录并绑定网易云会员账号" : "请绑定网易云会员账号";
      return build("vip_required", true, `该曲目受网易云 VIP 会员限制，当前${statusText}，${actionTip}`);
    }
    if (session === "unknown") {
      return build(
        "vip_required",
        true,
        `该曲目受网易云 VIP 会员限制，当前${statusText}，暂时无法验证网易云会员状态，请稍后重试`
      );
    }
    if (accountVip === false) {
      return build(
        "vip_required",
        true,
        `该曲目受网易云 VIP 会员限制，当前绑定的网易云账号非 VIP 会员，${statusText}`
      );
    }
    if (accountVip === true) {
      return build(
        "vip_required",
        true,
        `当前绑定的网易云账号已是会员，但平台仍对该曲目${statusText}（可能受版权地区或额外付费权益限制）`
      );
    }
    return build(
      "vip_required",
      true,
      `该曲目受网易云 VIP 会员限制，当前${statusText}，请确认绑定的网易云账号具备有效会员权益`
    );
  }

  if (status === "unavailable" && (effectiveFee === 0 || input.code === -110 || input.code === 404)) {
    return build("no_copyright", false, "该曲目在网易云暂无版权或平台未提供音源");
  }

  if (hasAccount && session === "unknown") {
    return build("unknown", false, "暂时无法验证网易云登录，请稍后重试");
  }
  if (!hasAccount && status === "preview") {
    const actionTip = loggedIn === false ? "请登录并绑定音乐平台" : "请绑定网易云账号";
    return build("auth_required", false, `当前曲目仅返回试听，${actionTip}`);
  }
  if (status === "preview") {
    return build("unknown", false, "网易云登录有效，当前曲目仅返回试听");
  }
  return build("unknown", false, "找不到对应音源");
}

/** 结合 QQ 音乐的付费标记、播放权限和会话状态判断受限原因。 */
export function detectQqRestriction(input: DetectQqRestrictionInput): RestrictionDiagnosis {
  const { pay, action, hasSession, loggedIn, status = "unavailable" } = input;

  const build = (
    reason: PlaybackRestriction["reason"],
    isVipRestricted: boolean,
    message: string
  ): RestrictionDiagnosis => ({
    restriction: {
      reason,
      isVipRestricted,
      platform: "qq",
      upstreamCode: input.upstreamCode,
      status,
      accountVip: null,
    },
    message,
  });

  if (input.sessionState === "invalid") {
    return build("session_expired", false, "QQ 音乐登录校验未通过，请在「音源与账号同步」中重新扫码绑定");
  }
  if (input.sessionState === "unknown") {
    return build("unknown", false, "暂时无法验证 QQ 音乐登录，请稍后重试");
  }
  if (input.requestFailed || (hasSession && input.upstreamCode)) {
    const code = input.upstreamCode ? `（错误码 ${input.upstreamCode}）` : "";
    return build("unknown", false, `QQ 音乐未返回播放地址${code}，请稍后重试`);
  }

  // 数字专辑需要单独付费，优先于会员限制判断。
  if (pay?.pay_album === 1 && pay.pay_month !== 1) {
    return build(
      "paid_album",
      false,
      "该曲目属于 QQ 音乐付费数字专辑，需单独购买专辑后播放（非普通会员曲目）"
    );
  }

  if (pay?.pay_play === 1 || pay?.pay_month === 1) {
    if (!hasSession) {
      const actionTip = loggedIn === false ? "请登录并扫码绑定 QQ 音乐会员账号" : "请扫码绑定 QQ 音乐会员账号";
      return build("vip_required", true, `该曲目受 QQ 音乐 VIP 会员限制，暂不可播放，${actionTip}`);
    }
    return build(
      "vip_required",
      true,
      "该曲目受 QQ 音乐 VIP 会员限制，当前账号可能非会员或授权权限不足，暂不可播放"
    );
  }

  if ((pay && pay.pay_play === 0 && pay.pay_month === 0) || action?.switch === 0) {
    return build("no_copyright", false, "该曲目在 QQ 音乐暂无版权或平台未提供音源");
  }

  if (!hasSession) {
    const actionTip = loggedIn === false ? "请登录并扫码绑定 QQ 音乐账号" : "请重新扫码绑定音乐账号";
    return build("auth_required", false, `QQ 音乐未提供可用音源，${actionTip}`);
  }
  return build("unknown", false, "QQ 音乐未提供可用音源，请检查授权和播放权限");
}

/** 根据登录状态细化 QQ 音乐的受限提示。 */
export function refineQqRestrictionForUser(
  restriction: PlaybackRestriction | undefined,
  message: string,
  loggedIn: boolean,
  hasSession: boolean
): RestrictionDiagnosis {
  if (!restriction) {
    return detectQqRestriction({ hasSession, loggedIn, status: "unavailable" });
  }
  if (!loggedIn && !hasSession) {
    if (restriction.reason === "vip_required") {
      return {
        restriction,
        message: "该曲目受 QQ 音乐 VIP 会员限制，暂不可播放，请登录并扫码绑定 QQ 音乐会员账号",
      };
    }
    if (restriction.reason === "auth_required") {
      return {
        restriction,
        message: "QQ 音乐未提供可用音源，请登录并扫码绑定 QQ 音乐账号",
      };
    }
  }
  return { restriction, message };
}
