import { ArrowRight } from "lucide-react";
import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <main className="course-content" id="main-content" tabIndex={-1}>
      <div className="eyebrow">404</div>
      <h1>没有找到这个页面</h1>
      <p className="course-question">可以回到知识库主章节，继续选择想了解的专题。</p>
      <Link className="site-action" to="/?section=toc">
        进入知识库主章节
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </main>
  );
}
