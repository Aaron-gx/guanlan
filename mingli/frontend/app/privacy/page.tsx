"use client";

/** 隐私政策与使用边界：全站声明的唯一承载页（各页面不再重复散写）。 */

import Link from "next/link";
import { useLocale } from "@/lib/i18n";

export default function PrivacyPage() {
  const { t } = useLocale();
  return (
    <main className="max-w-[860px] mx-auto px-[var(--space-md)] md:px-[28px] pt-[32px] pb-[80px]">
      <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--ink)] m-0 mb-[6px]">隐私政策与使用边界</h1>
      <p className="m-0 mb-[24px] text-[0.8125rem] text-[var(--ink-light)]">
        本页集中说明观澜的数据处理方式与研究边界，全站各功能均以本页为准。
      </p>

      <div className="flex flex-col gap-[16px]">
        <section className="panel p-[18px_20px]">
          <h3 className="!text-[0.9375rem] font-display m-0 mb-[8px]">一、数据存储与账户隔离</h3>
          <ul className="m-0 pl-[18px] text-[0.875rem] leading-[1.9] text-[var(--ink)]">
            <li>你的全部数据（人物档案、命盘、解读记录、预测与验证、设置）保存在<strong>本机数据库</strong>，本系统不设云端账户，数据不主动上传到任何服务器。</li>
            <li>记录一经创建只读留痕、可全程溯源；你可以随时自行备份或删除整个数据文件。</li>
            <li><strong>多账户隔离</strong>：每个账户只能看到自己创建的档案；查看他人档案须由档案主人在「档案页 → 亲属共享」显式授权（共享仅授予查看与排盘，不含删除权）。</li>
          </ul>
        </section>

        <section className="panel p-[18px_20px]">
          <h3 className="!text-[0.9375rem] font-display m-0 mb-[8px]">二、AI 功能的数据处理</h3>
          <ul className="m-0 pl-[18px] text-[0.875rem] leading-[1.9] text-[var(--ink)]">
            <li>深读、合婚、解卦、K线深批等 AI 功能，会把<strong>与你当前操作相关的命理数据</strong>发送到<strong>你自己配置的 AI 服务商</strong>完成分析。</li>
            <li>发送内容不包含你的档案姓名等身份信息；AI 返回结果保存在本机。</li>
            <li>AI 生成的解读属于辅助参考，不构成任何专业意见。</li>
            <li>不使用 AI 功能时，所有排盘与规则分析均在本地完成，不发生任何外部请求。</li>
          </ul>
        </section>

        <section className="panel p-[18px_20px]">
          <h3 className="!text-[0.9375rem] font-display m-0 mb-[8px]">三、研究边界声明</h3>
          <ul className="m-0 pl-[18px] text-[0.875rem] leading-[1.9] text-[var(--ink)]">
            <li>本系统的规则报告、评分与解读，仅供<strong>传统命理文化研究与自我观察参考</strong>。</li>
            <li>不构成医疗、法律、投资建议；身心健康相关内容仅作传统文化语境下的倾向提示，就医问诊请循正规渠道。</li>
            <li>不做宿命断语：不预测死期、不断吉凶成败、不使用恐吓性表述。</li>
            <li>「验证本」中的预测为<strong>预注册研究性质</strong>：先记录、后经历、再裁决，用于检验方法本身，而非人生指导。</li>
            <li>名人案例库为公开历史资料的研究整理，不代表对任何人物或机构的评价。</li>
          </ul>
        </section>

        <section className="panel p-[18px_20px]">
          <h3 className="!text-[0.9375rem] font-display m-0 mb-[8px]">四、内容来源</h3>
          <ul className="m-0 pl-[18px] text-[0.875rem] leading-[1.9] text-[var(--ink)]">
            <li>历法与干支计算基于开源历法库（lunar 系，MIT 协议）；紫微排盘使用开源引擎 iztro（MIT）。</li>
            <li>规则体系（调候、旺衰、格局等）整理自传统命理典籍，均标注出处与口径版本。</li>
          </ul>
        </section>
      </div>

      <div className="mt-[24px] text-center print:hidden">
        <Link href="/settings" className="btn-ghost no-underline !text-[0.8125rem]">← {t("nav.settings")}</Link>
      </div>
    </main>
  );
}
