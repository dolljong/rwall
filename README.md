# rwall — 역T형 옹벽 구조검토 (아카이브)

> **⚠️ 이 리포지토리는 아카이브되었습니다. 여기서 수정하지 마세요.**
>
> 앱은 **[dolljong/kcsc](https://github.com/dolljong/kcsc)** 로 이관되어
> "건설기술 코너"의 계산기 도구 중 하나(`/tools/rwall`)로 운영됩니다.
>
> | 항목 | 이관 후 위치 |
> |---|---|
> | 앱 본체 | `kcsc/public/rwall/{index.html, engine.js}` |
> | 페이지 래퍼 | `kcsc/app/tools/rwall/page.tsx` |
> | 엑셀 원본(설계근거) | `kcsc/docs/rwall/역T형 옹벽(작업중).xls` |
>
> 이관 시점 스냅샷 = 이 리포의 마지막 커밋.

---

역T형 옹벽의 안정검토(전도·활동·지지력·편심)와 부재설계(벽체·앞굽·뒷굽)를
수행하는 단일 페이지 계산서 웹앱. SI 단위(kN·m·MPa).

계산 엔진(`engine.js`)은 엑셀 `역T형 옹벽(작업중).xls` 의 **'수정' 시트** 수식을
이식한 것이며, 부재설계는 SI 정합 수식을 사용한다.

이관 후에는 kcsc 의 공용 저장 위젯(`/tools-save.js` → `/api/tools/rwall`)에
의존하므로 **이 리포만으로는 서버 저장 기능이 동작하지 않는다.**
