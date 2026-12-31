// 자동 생성 파일 — OSRM 항구 → 구장 경로를 27m 오차 이내로 단순화했습니다.
// 생성일: 2026-12-31 · 출처: OSRM(OpenStreetMap 도로 데이터) 최단시간 경로(간선도로 우선)
// roadKm/roadMin: 은카타베이 항구 → 구장 도로 거리(km)/OSRM 소요시간(분), snapM: 구장 좌표에서 가장 가까운 도로까지 거리(m)
// line: 도로 경로선(polyline 압축 문자열, 지도 표시용) · realMin: 현지 확인 육로 소요시간(분, 직접 입력값 — 재생성해도 유지됨)
const venueRoutes = {
  "port": {
    "nameKo": "은카타베이 항구",
    "nameEn": "Nkhata Bay Port",
    "lat": -11.607396054564349,
    "lng": 34.3006527790571
  },
  "boatHours": [
    4,
    6
  ],
  "roadTimeFactor": [
    1.2,
    1.5
  ],
  "routes": {
    "-11.44338,34.00202": {
      "roadKm": 50.3,
      "roadMin": 45,
      "snapM": 61,
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhBhAnFcDlBsa@rHsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUkMhIoIEgIeFyI}@gMeGqO?{DkCiNeTa]qAiJwBgPtFuJmKcRgBqCfH~D|SkG|NoMbNfBvX_BnKrCzGqHpUfAbOvIbQoAlb@nDrQu@rR}BdMmSl\\mFzv@uGlR_@bMe]Q_DpJmQvN{JzZ{FvJk[hNoFf@"
    },
    "-12.35306,33.55134": {
      "roadKm": 192.4,
      "roadMin": 144,
      "snapM": 55,
      "realMin": [
        266,
        325
      ],
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhBhAnFcDlBsa@rHsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUiL|HqJDgIeFyI}@gMeGqO?{DkCiNeTa]qAiJwBgPtFuJmKwNoBkBFqCfH~D|SkG|NoMbNfBvX_BnKrCzG[nDgGbMG`J`A~FvIbQoAlb@hDnP?nHmDlXmSl\\mFzv@uGlRq@xHjEvZpI~|AjCjLdM|Nj^pMpgAjeA~r@vw@fOfFzh@lCjNpD`J`HdYl`@xa@ld@zMlHj_Ah[ze@jc@ji@|JlHnFbFjKjG|z@vS~m@j@`H_IlZd@|Y_AfDaGlEqYjG_GhFoR~_An@zM|NrQfDbKtAx_@{AlV_NxLcCpIuGvd@JzDlD|GdJbD~PuBxE`@vHbFjHnPtUfDbHtDz^bc@zThPpJfTjKtJ~A`PdEfGfJtCfOaCjMjDpO]hFfBfB|CP`JwLdn@pAtIxC|DlW`Q`UlBpI`D~RjUnlApgAvhAbb@d]pH`NnG`KlLpSlf@hHlIdMnEnMAvMyEdSiRjOwHnMiBh\\|@zKzCbJ`Gxv@t{@vIzE`LfClOX~vBiH~V|BrJYhKyC`]}UxhA_b@`JwAdVn@l~@vXjPfBdgB{\\tHNxVdFdaAeO`NQjQhBrWmAnIuD|ImKhIqBhTpAvP~F|k@j_@rJ~Dt`@xDbRm@vSwHfLqHtJkSzPgPpRwfArDuLzI{LvRoNhOaUvHiCfSxD|KbNdPxJ|TtI|JvMbk@j^lNpPp|@~Qnd@dXpGRrb@gLrUaCdYPxe@|GnO|K~LzY~MxCrDdC`c@lo@vIlRz@|KvB~En_@hTn}AnzA`HrDzGbA~k@EhIdDjEzFpBzMsChZbId[n@b_@``@xu@fBbKmDpYoT|WeC`HNr{@rAdGrTx^tGpQr\\|Lli@yAlNpIjJ~BxCbEhAfObBxDzUjPje@vc@vUp@vM}CdELfd@p_@tYjHpPAf[nVtHrC`Jd@xh@mB~MvCtZfZdEdZxd@zWpApFyBjM`AnGbObXhRxMzJjj@rD|EbHvCjcAy@|JdErRtPhQnD~m@qGjUmEzE_EbEyJ~Dms@nEeOtb@wc@jf@u|@lNkJ|RaEnQX~QtFjMpKlKbT~GhHln@`Ud~@rn@|FjAzFw@~JiF~KCjQ_DtStCrIi@jGkDlJgQbHqG`aAcZvHNlZtGbT[hSjDb`@_LzUaAvNaIbTs@zED`G|B~s@nk@dFv@jRc@ve@jLzDsB`FuLf]VtJmEdCkFfMsl@jPqRzOiMbIkCpr@cGtPXhg@dTdb@lDnG`EpHhKpJxDlGVxa@sDfNlAtMvH|Zja@r]hiAdGjH|GfCvxAfM~s@tXjoA|{@ja@pLtQ`JlCpDlFvWbQdVhSrPxLxUbLpLx{@jk@~OhF`e@~IxRnLlKpNf[ro@ph@f_Bdy@lhAwJfR|Ed@"
    },
    "-11.83193,34.16494": {
      "roadKm": 41.4,
      "roadMin": 32,
      "snapM": 29,
      "realMin": [
        40,
        50
      ],
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMwGvOLjGbG~GpO`CpKzFlB_BlKo@zGaHnCq@pTtG`]aCjTfPfStJzPmDrGl@xErElItCjCnH|BtAlY}@lOhBbCpDEvNdC|AjKr@bI`Q|Bf@vEyCbJwA~TvBjB`CdEtSnPzKzDr@nKqBdNfF@hNxHfJtBhJrWpEtDnCvPb@xH|B|DaBdAuE_IwLnDaVgGiRv@oPnBgD|RwFvNdIbVtGnCMfCsCf@uLhC}D}AkLzMiXrEGjHtDvPoDnHmLdO_BpE}HpImBvLXjMhDbSbBvLiDvDThClGgCfNlD~VoIpSe@|KzAlGiAxGjC~H_@`ItB~DpK|CtDbP|IvJnElc@hCtFfIzEzEd@bUaIxU}@pKvFjIB`F|BtHPxJ~G|LyCh^hB|HzNbPnLLxMzEnJ`A`LrQv^dHzD|M`AdRnFhfAnf@nJxLxOri@dMtRli@|XdMrC`lA}BnN~AtNvE|^zTh_@`f@fd@tXnSjVxPxIw@jD~FlOxGvC"
    },
    "-10.43812,34.24420": {
      "roadKm": 204.1,
      "roadMin": 158,
      "snapM": 35,
      "realMin": [
        283,
        346
      ],
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhBhAnFcDlBsa@rHsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUkMhIoIEgIeFyI}@gMeGqO?iHqGuH}MuCyAqZy@iJwBgPtFoKuKiQ_BgChDzDhWqGnOgM|L~A|Y_BnKrCzGqHpUfAbOvIbQoAlb@nDrQu@rR}BdMmSl\\mFzv@uGlR_@bMic@QoOpAyeCxo@}^r`@ie@d_@qd@zm@mNjZa\\nTmGjJcKf`@qEx_@{Trq@a@tKvBlUkAzK}e@b|@iDtJA`OtGbb@g@ni@u@|JuU~iA@dSjEv]B|JeDfQaFxImJtIw^lQcT|[iIpGef@fUyNxJq`@jNcJTga@}DaSYm[~Baw@hNgR\\an@iJe^uO_OoCsr@d@_|@mE{NbCaK~JwH|Cw^Mq\\uF{u@m[sHu@iHhAoExC{Rv_@uF|Do`@rD}TrN_HnB{g@n@aMdEoSnNyObD_LaAa^eLqh@u`@}Jk@gWrB}|@mWo_@oCw{@mMgQxAkQtJcKnBcw@}Fij@`B{SeB_o@cM}xCsVezCOyf@}GoSnD_FWqKcIiOkDkIuHiPuG}S{Na`@yQkn@uj@kIsNqFyEqgAs^wcCidA{RmPqKoU_PeKmf@mIot@yCyb@qG}I}Cq`A{j@qTi\\sL{Jk^yd@iIyFic@aP}oAiNkTqJ{g@qLyl@qWyn@_QeUkOmLsM}M}k@qE{IsVoRuvAo|A}FwN}Key@}C_K}~@ykAoYoQgMeOe_A_Y{X{KqSmR_`@mOmNqKuQuFwE{FsEqT{PwU_f@sPsPf@{LkEwCuHxCoLaAcHgSkOu[iPuP{Dqa@tFcICaDsA_PcTaHoFqLeU}JsLBqF|H}R{DcM}HwEyEiJmImFmKsNoc@qU_I_OkFgFeDaLsPsC}^MgNsFyK_BsU~Ec_@wBqZcMg[uCeF_EgFgJkMoGkIcAe\\Nwc@_JqHaGkPqGuOmUkIcE{Fg@qErAsKE}H}BsDwEiCaUjBsNkHsG}EkJaCuYwEmFgPiGoHwOaWkMaCiFYsLgBaGaU_MaKeRwE]cD`BmIdS_Cl@eF_AiDfE{JlC_AfEfAdC{AvA{EGsTjEmCsDuCAeBmCoDu@qAaDsFf@qCgHXcDgAyBrAgCmByGbCyA`@cD`C}@bAqJ_BqB_@qGmFyHuAk@_PfFmHo@_HhBcAg@`@eGiA_BqJlAwB}@rBoIoDuGByFr@oAxKmBsD_IpA}E{@kDrCoE|@cGiCm@}J~CcBsDgBYwKtDcEeIuDbB_FLaBaAw@`BgEv@sAzBx@pDyD[oExGkAo@TyCsDpBkDoD~@{IjAq@`C`BlAaFpJcMfJu@zAsAxHLfEeCa@eCmU^{Q~EiEAqPmWiJmGak@kRcg@}Am[mKaEz@eDzKiFzFkFxAgIAmSoIsW}SyJoAwSh@sYiDcWsL}OlEk]xBgSfNcQhEgKdIaLpAaKbFqOiAaLnBkD`IhD`Y_EvLko@n^iXt_@eIbE_o@pOe`@cEw[rAie@q@s[{NkReWik@_f@yVma@gl@eu@ea@q{@gU}Oad@rC{RmIiSA{GhDuJhQwOtKeKlB_lAgPo|AxLg|AImY}CyvBm_@caA}@yVmFsOkAe~@tIoImiAQmRpAeOng@u`BxDmSbAL`EtM"
    },
    "-10.38298,34.21591": {
      "roadKm": 205.2,
      "roadMin": 155,
      "snapM": 40,
      "realMin": [
        279,
        341
      ],
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhBhAnFcDlBsa@rHsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUkMhIoIEgIeFyI}@gMeGqO?iHqGuH}MuCyAqZy@iJwBgPtFoKuKiQ_BgChDzDhWqGnOgM|L~A|Y_BnKrCzGqHpUfAbOvIbQoAlb@nDrQu@rR}BdMmSl\\mFzv@uGlR_@bMic@QoOpAyeCxo@}^r`@ie@d_@qd@zm@mNjZa\\nTmGjJcKf`@qEx_@{Trq@a@tKvBlUkAzK}e@b|@iDtJA`OtGbb@g@ni@u@|JuU~iA@dSjEv]B|JeDfQaFxImJtIw^lQcT|[iIpGef@fUyNxJq`@jNcJTga@}DaSYm[~Baw@hNgR\\an@iJe^uO_OoCsr@d@_|@mE{NbCaK~JwH|Cw^Mq\\uF{u@m[sHu@iHhAoExC{Rv_@uF|Do`@rD}TrN_HnB{g@n@aMdEoSnNyObD_LaAa^eLqh@u`@}Jk@gWrB}|@mWo_@oCw{@mMgQxAkQtJcKnBcw@}Fij@`B{SeB_o@cM}xCsVezCOyf@}GoSnD_FWqKcIiOkDkIuHiPuG}S{Na`@yQkn@uj@kIsNqFyEqgAs^wcCidA{RmPqKoU_PeKmf@mIot@yCyb@qG}I}Cq`A{j@qTi\\sL{Jk^yd@iIyFic@aP}oAiNkTqJ{g@qLyl@qWyn@_QeUkOmLsM}M}k@qE{IsVoRuvAo|A}FwN}Key@}C_K}~@ykAoYoQgMeOe_A_Y{X{KqSmR_`@mOmNqKuQuFwE{FsEqT{PwU_f@sPsPf@{LkEwCuHxCoLaAcHgSkOu[iPuP{Dqa@tFcICaDsA_PcTaHoFqLeU}JsLBqF|H}R{DcM}HwEyEiJmImFmKsNoc@qU_I_OkFgFeDaLsPsC}^MgNsFyK_BsU~Ec_@wBqZcMg[uCeF_EgFgJkMoGkIcAe\\Nwc@_JqHaGkPqGuOmUkIcE{Fg@qErAsKE}H}BsDwEiCaUjBsNkHsG}EkJaCuYwEmFgPiGoHwOaWkMaCiFYsLgBaGaU_MaKeRwE]cD`BmIdS_Cl@eF_AiDfE{JlC_AfEfAdC{AvA{EGsTjEmCsDuCAeBmCoDu@qAaDsFf@qCgHXcDgAyBrAgCmByGbCyA`@cD`C}@bAqJ_BqB_@qGmFyHuAk@_PfFmHo@_HhBcAg@`@eGiA_BqJlAwB}@rBoIoDuGByFr@oAxKmBsD_IpA}E{@kDrCoE|@cGiCm@}J~CcBsDgBYwKtDcEeIuDbB_FLaBaAw@`BgEv@sAzBx@pDyD[oExGkAo@TyCsDpBkDoD~@{IjAq@`C`BlAaFpJcMfJu@zAsAxHLfEeCa@eCmU^{Q~EiEAqPmWiJmGak@kRcg@}Am[mKaEz@eDzKiFzFkFxAgIAmSoIsW}SyJoAwSh@sYiDcWsL}OlEk]xBgSfNcQhEgKdIaLpAaKbFqOiAaLnBkD`IhD`Y_EvLko@n^iXt_@eIbE_o@pOe`@cEw[rAob@c@s[}LeUqYik@_f@yVma@gl@eu@ea@q{@gU}Oad@rC{RmIiSA{GhDuJhQwOtKwIjBmmAePo|AxLg|AImY}CyvBm_@caA}@yVmFsOkAky@fIac@j@yiGeNf@_QsB]"
    },
    "-11.77133,34.22644": {
      "roadKm": 33.2,
      "roadMin": 29,
      "snapM": 56,
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMwGvOLjGbG~GpO`CpKzFlB_BlKo@zGaHnCq@pTtG`]aCjTfPfStJzPmDrGl@xErElItCjCnH|BtAlY}@lOhBbCpDEvNdC|AjKr@bI`Q|Bf@vEyCbJwA~TvBjB`CdEtSnPzKzDr@nKqBdNfF@hNxHfJtBhJrWpEtDnCvPb@xH|B|DaBdAuE_IwLnDaVgGiRv@oPnBgD|RwFvNdIbVtGnCMfCsCf@uLhC}D}AkLzMiXrEGjHtDvPoDnHmLdO_BpE}HpImBvLXjMhDbSbBbQeDvBtA|@hEgCfNlD~VoIpSe@|KzAlGiAxGjC~H_@`ItB~DpK|CtDbP|IvJnElc@rDvG|GxDzEd@bUaIxU}@pKvFjIB`F|BtHPxJ~GnKwCx^tAnC|BbFhLjOtKLxMzEnJ`BjNrPl\\|JlErQr@nQqLrU{JxAuDmAwLr@gKpBiEnLmI~DZ"
    },
    "-11.72205,34.29656": {
      "roadKm": 24.2,
      "roadMin": 26,
      "snapM": 67,
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMwGvOLjGxCrEtGrCdJx@pKzFlB_BlKo@zGaHnCq@pTtG`]aCjTfPfStJzPmDrGl@xErElItCjCnH|BtAlY}@lOhBbCpDEvNdC|AjKr@bI`Q|Bf@vEyCbJwA~TvBjB`CdEtSnPzKzDr@nKqBdNfF@hNxHfJtBhJrWpEtDnCvPb@xH|B|DaBdAuE_IwLnDaVgGiRfBuShMgGrFq@vNdIbVtGnCMfCsCf@uLhC}D}AkLbL_WhEeArGxDtCHzPwEnF_K`QmCfD}GcB{KjBqIvMc\\lO}NrDqOnHsOv@wIhRuPpJgBzTuj@`MsIrC]"
    },
    "-11.90106,33.55323": {
      "roadKm": 165.6,
      "roadMin": 130,
      "snapM": 52,
      "realMin": [
        235,
        287
      ],
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhBhAnFcDlBsa@rHsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUkMhIoIEgIeFyI}@gMeGqO?iHqGuH}MuCyAqZy@iJwBgPtFoKuKiQ_BgChDzDhWqGnOgM|L~A|Y_BnKrCzGqHpUfAbOvIbQoAlb@nDrQu@rR}BdMmSl\\mFzv@uGlRq@xHjEvZhLvfBlE`JtFhF``@vNpgAjeA~r@vw@fOfFzh@lCjNpD`J`HdYl`@pe@dg@njA~a@ze@jc@|e@hI~MxJvEnPrEbs@vS~m@j@`H_IlZd@|Y_AfDaGlEqYjG_GhFoR~_An@zM|NrQfDbKrAjd@uBpSsKjIiCtF_Iji@rA~IxD|DvEtAxRkBrHhA|EzDjHnPtUfDbHtDz^bc@zThPpJfTjKtJ~A`PdEfGfJtCfOaCjMjDpO]hFfBfB|CP`JwLdn@pAtIxC|DlW`Q`UlBpI`D~RjUnlApgAvhAbb@d]pH`NnG`KlLzUxi@~ItHzMjCvOqA~ZcW`MyGxOgCrTT~LbBjLhFzx@n}@nSrJxPnAd{BqHt]`CfPwD`]}UxhA_b@`JwAdVn@l~@vXjPfBdgB{\\tHNxVdFdaAeO`NQjQhBrWmAnIuD|ImKhIqBhTpAvP~F|k@j_@rJ~D`l@vDxPeDzR}JpEwEdHePvNoMvDkI|Nc_ArDuLzI{LvRoNhOaUnJgCnQvD|KbNdPxJ|TtI|JvMbk@j^lNpPp|@~Qnd@dXpGRrb@gLp\\mCdX|@fd@hItMbMbI|TvCvB|NfDfa@ll@xLxVz@|KvB~En_@hTn}AnzAjNjFlk@KbNfF`GhOmCf_@bId[n@b_@``@xu@|A`HmCb[gV`[eC~LpAhy@fVvb@nFdPx]hNli@yAlNpIjJ~BxCbEhAfObBxDzUjPtc@~b@lWhAvM}CdELfd@p_@tYjHpPAf[nVtHrC`Jd@xh@mB~MvCtZfZdEdZxd@zWpApFyBjMj@bFzMhW`UhQjIng@bIfJcArAam@pEsFbC_JvYy@nNv@jViD`HgF|Aqa@r@oi@zUmI^omAeMuMJ_VtGyQfByMtOkUxE}HpPcEjEka@xIci@dAw}B~X}Fc@gL}EgGMi\\xGui@rUyr@cLaFdBqJdOuPiAeCvb@kW|CgIzD}DfFW`CvEzGKdCkQnf@u@xGyEfI|Nl_@~BxUvMjn@zK|VjLrd@"
    },
    "-11.45963,34.00872": {
      "roadKm": 48.9,
      "roadMin": 43,
      "snapM": 67,
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhBhAnFcDlBsa@rHsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUkMhIoIEgIeFyI}@gMeGqO?{DkCiNeTa]qAiJwBgPtFuJmKcRgBqCfH~D|SkG|NoMbNfBvX_BnKrCzGqHpUfAbOvIbQoAlb@nDrQu@rR}BdMmSl\\mFzv@yH~VEjJdDbOnBv[aKf@UoF}@V"
    },
    "-10.99697,33.95859": {
      "roadKm": 113.5,
      "roadMin": 88,
      "snapM": 3,
      "realMin": [
        155,
        189
      ],
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhBhAnFcDlBsa@rHsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUkMhIoIEgIeFyI}@gMeGqO?{DkCiNeTa]qAiJwBgPtFuJmKcRgBqCfH~D|SkG|NoMbNfBvX_BnKrCzGqHpUfAbOvIbQoAlb@nDrQu@rR}BdMmSl\\mFzv@uGlR_@bMic@QoOpAyeCxo@}^r`@ie@d_@qd@zm@yNxZwXpQaHrHmMnd@qEx_@{Trq@a@tKvBlUkAzK}e@b|@iDtJA`OtGbb@Oj]mA`WuU~iA@dSvExa@sAhRyL~Tgf@vWqWj_@{|@df@mUxJ_LzBq~@kEm[~Baw@hNwNb@qq@oJe^uOgWeDkj@z@a`AiEyJ~BaK~JwH|Cob@]yXeF{u@m[sHu@iHhAoExC{Rv_@uF|Do`@rD}TrN_HnB{g@n@aMdEsWpPiN`BcKuAi\\qKqh@u`@}Jk@gWrB}|@mWo_@oCw{@mMgQxAkQtJcKnBcw@}Fij@`B{SeB_o@cM}xCsVezCOyf@}GaXjDmEuAqGaGiOkDkIuHiPuG}S{Na`@yQkn@uj@kIsNqFyEqgAs^wcCidA{RmPqKoU_PeKmf@mIot@yCyb@qG}I}CadAmn@kLkS{[u\\~K_Lq@sF"
    },
    "-11.37485,33.88686": {
      "roadKm": 66.8,
      "roadMin": 55,
      "snapM": 21,
      "realMin": [
        93,
        114
      ],
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhBhAnFcDlBsa@rHsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUkMhIoIEgIeFyI}@gMeGqO?iHqGuH}MuCyAqZy@iJwBgPtFoKuKiQ_BgChDzDhWqGnOgM|L~A|Y_BnKrCzGqHpUfAbOvIbQoAlb@nDrQu@rR}BdMmSl\\mFzv@uGlR_@bMic@QoOpAyeCxo@}^r`@ie@d_@qd@zm@yNxZwXpQaHrHmMnd@qEx_@{Trq@a@tKvBlUkAzK}e@b|@iDtJA`OtGbb@Oj]mA`WuU~iA@dSvExa@sAhRyL~Tgf@vWqWj_@sMvHf@_D"
    },
    "-11.60620,34.28362": {
      "roadKm": 2.5,
      "roadMin": 3,
      "snapM": 91,
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTdFr`@u@lP"
    },
    "-11.92531,33.75763": {
      "roadKm": 124.4,
      "roadMin": 96,
      "snapM": 45,
      "realMin": [
        166,
        203
      ],
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhBhAnFcDlBsa@rHsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUiL|HqJDgIeFyI}@gMeGqO?{DkCiNeTa]qAiJwBgPtFuJmKwNoBkBFqCfH~D|SkG|NoMbNfBvX_BnKrCzG[nDgGbMG`J`A~FvIbQoAlb@hDnP?nHmDlXmSl\\mFzv@uGlRq@xHjEvZpI~|AjCjLdM|Nj^pMpgAjeA~r@vw@fOfFzh@lCjNpD`J`HdYl`@xa@ld@zMlHj_Ah[ze@jc@ji@|JlHnFbFjKjG|z@vS~m@`@dKuHhWd@|Y_AfDaGlEqYjG_GhFoR~_An@zM|NrQfDbKrAjd@uBpSsKjIiCtF_Iji@rA~IxD|DvEtAxRkBrHhA|EzDjHnPtUfDbHtDz^bc@zThPpJfTjKtJ~A`PdEfGfJtCfOaCjMjDpO]hFfBfB|CP`JwLdn@pAtIxC|DlW`Q`UlBpI`D~RjUnlApgAvhAbb@d]pH`NnG`KlLzUxi@~E`FvJ|DhL`@nJ_B`ZuVjOwHnMiBrTT~LbBjLhFzx@n}@nSrJxPnAd{BqHt]`CfPwD`]}UxhA_b@`JwAdVn@l~@vXjPfBdgB{\\tHNxVdFdaAeO`NQjQhBrWmAnIuD|ImKhIqBhTpAvP~F|k@j_@rJ~D`l@vDxPeDzR}JpEwEdHePvNoMvDkI|Nc_ArDuLzI{LvRoNhOaUnJgCnQvD|KbNdPxJ|TtI|JvMbk@j^lNpPp|@~Qnd@dXpGRrb@gLp\\mCdX|@fd@hItMbMbI|TvCvB|NfDfa@ll@xLxVz@|KvB~En_@hTn}AnzAjNjFzWA`@cL|CsAhHd@"
    },
    "-11.45843,33.41840": {
      "roadKm": 140,
      "roadMin": 153,
      "snapM": 41,
      "realMin": [
        300,
        300
      ],
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhBhAnFcDlBsa@rHsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUkMhIoIEgIeFyI}@gMeGqO?{DkCiNeTa]qAiJwBgPtFuJmKcRgBqCfH~D|SkG|NoMbNfBvX_BnKrCzGqHpUfAbOvIbQoAlb@nDrQu@rR}BdMmSl\\mFzv@uGlR_@bMic@QoOpAyeCxo@}^r`@oWrQ}VvWmZtb@iOj[o^~VyEpJmIp\\qEx_@{Trq@a@tKvBlUkAzK}e@b|@iDtJA`OtGbb@g@ni@u@|JuU~iA@dSvExa@u@jOiDtKcMlOuc@nUmUl]{|@df@mUxJ_LzBs@rFoJzJex@dg@wJxDku@zKcHfKwRbj@qAdYn@zEpK`RrPhL`HhTlDhFbfA~Xtf@jc@fs@~b@|G`IdDvK|CjYtX~`@f@jHcAnGpBrc@~E`RqIp`@qK|ImBxHOdL`HrVv~AbaB`Uhf@tRdV`RnKt_@n`@xY|g@j@dQ`J~MZxE}Cb_@bA|FfClB|MjBlJ|GYlCgKhLnJbYWrHyBnLeGhFkGhOdH~Lt@tOu@zH}ItLZlF}AvBxFnQqBnAmDK_BdDkE~AiElOsHlL_UnJkz@pvAcFnU{Qt\\aFf\\uQpc@UtIhCfVlEjM|c@vWtKrCtLtJnR^rJtDfZaDjb@dCr^`QvMzBnFhErInn@~PvPxExBxwBwUbt@hCd|@zXvVtS`j@fAzw@wLbFpEhFlQx[zj@jPfNkVtMcHlGw@xJrBvSeCpSuUr\\oEjRrJpLtBjRnGzBcBf^pA|QvDrMpJ~QtAxJhFbMhG~]DvKfF~PQvY|Jv[cCvJRnToH`]of@`~@kCbJLlL|R|dBeCfJ}VnYyaAvR}H`Eee@fpAuJlzA}BlNuLbe@sg@noAqGjsD{Nfo@vEhJ~_@yR"
    },
    "-11.42650,34.02307": {
      "roadKm": 53.2,
      "roadMin": 48,
      "snapM": 61,
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhB~A|Ci@pBcf@`KsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUkMhIoIEgIeFyI}@gMeGqO?{DkCiNeTa]qAiJwBgPtFuJmKcRgBqCfH~D|SkG|NoMbNfBvX_BnKrCzGqHpUfAbOvIbQoAlb@nDrQu@rR}BdMmSl\\mFzv@uGlRc@fMec@UoOpAy{B`k@kKpEsBmF~EmKgBuBiGoV}Kyt@cCM"
    },
    "-10.95779,33.64981": {
      "roadKm": 139.6,
      "roadMin": 128,
      "snapM": 55,
      "realMin": [
        235,
        287
      ],
      "line": "fbzeAskjpEhCdC[`J{FbCoJmDkBjA|LxRoBnTfFbb@cC~^oEzPHlMgGpMUlEfAhFnExDnRlDfQ|LnB`[}AdHsJ|L}WvRgd@fIsHlEmWre@_[|X{g@b_@kTl\\ya@`\\{_@x~@uk@`f@mO~Hai@g@yHpAwEtCkVj`@mBfeArAdQ}g@v[sIfOgGrc@Gz]pNxz@iFzW}HxR}Et^}NvRaAxFr@dFnPxR|KbZ_N~KkDdJaLjD}E~IVtEdKpTd@tG}Pnd@LlQvDdGpTvD`RxHfB`GcHjRj@~Ivg@tTbKhBhAnFcDlBsa@rHsXzVuGVsGwE}IsB{B\\}GlHe@fNaIrEgBz]sAdCsMrHcRy@}IrKaK`AoPhLyF`SoPj@aTjIwShUqFE{CbC_MrUkMhIoIEgIeFyI}@gMeGqO?iHqGuH}MuCyAqZy@iJwBgPtFoKuKiQ_BgChDzDhWqGnOgM|L~A|Y_BnKrCzGqHpUfAbOvIbQoAlb@nDrQu@rR}BdMmSl\\mFzv@uGlR_@bMic@QoOpAyeCxo@}^r`@ie@d_@qd@zm@mNjZa\\nTmGjJcKf`@qEx_@{Trq@a@tKvBlUkAzK}e@b|@iDtJA`OtGbb@g@ni@u@|JuU~iA@dSvExa@u@jOiDtKmHfKgf@vWcT|[iIpGef@fUyNxJq`@jNcJTga@}DaSYm[~Baw@hNgR\\an@iJe^uO_OoCsr@d@_|@mE{NbCaK~JwH|Cw^Mq\\uF{u@m[sHu@iHhAoExC{Rv_@uF|Do`@rD}TrN_HnB{g@n@aMdEsWpPiN`BcKuAi\\qKqh@u`@}Jk@gWrB}|@mWo_@oCw{@mMgQxAkQtJcKnBcw@}Fij@`B{SeB_o@cM}xCsVezCOyf@}GoSnD_FWqKcIiOkDkIuHiPuG}S{Na`@yQkn@uj@kIsNqFyEebA_\\eeAsc@_UzxAkVoHsUwCo`@b[gGtLgGzF_HtQhA|SzExFhAhIs@bBmBH_C`XsGpOj@nYqHrUwX~e@aS`ScQjJy@hBzEjk@lKzXBxJ_Mfn@rBb][~e@}IxgBkBpGmI~LmAnJG`Z{MrZpCf_@hSljA\\fJaBhOkDhKeO~RcrD~{CoH|IqHvX{RhmAqEziAiEhh@gSdjBiMly@wg@fhCmd@fs@wS|f@"
    }
  }
};
