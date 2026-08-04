import { useState, useEffect } from "react";
import { JarvisFrame } from "./JarvisFrame";
import { Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer } from "recharts";
import { ChartContainer } from "../ui/chart";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../ui/accordion";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { Pencil, X, Check } from "lucide-react";
import { getPersona, updatePersona, type PersonaDimension } from "../../lib/api";

interface PersonaProfileProps {
  onClose?: () => void;
  onMinimize?: () => void;
}

interface DimensionItem {
  subject: string;
  A: number;
  fullMark: number;
  description: string;
}

const fallbackData: DimensionItem[] = [
  { subject: "活跃时段", A: 80, fullMark: 100, description: "你倾向于在晚上 20:00-23:00 进入深度工作状态，上午的创造力较低。" },
  { subject: "常用工具", A: 90, fullMark: 100, description: "高频使用 VS Code、Chrome、微信。对命令行和脚本工具依赖很强。" },
  { subject: "表达风格", A: 65, fullMark: 100, description: "你的表达直接、信息密度高，倾向于用列表和代码块组织思路。" },
  { subject: "决策模式", A: 70, fullMark: 100, description: "你喜欢先收集资料再决策，但在熟悉领域会快速尝试。" },
  { subject: "技能领域", A: 85, fullMark: 100, description: "核心技能集中在软件开发、AI 应用和系统架构设计。" },
];

export function PersonaProfile({ onClose, onMinimize }: PersonaProfileProps) {
  const [data, setData] = useState<DimensionItem[]>(fallbackData);
  const [loading, setLoading] = useState(true);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editText, setEditText] = useState("");

  useEffect(() => {
    getPersona()
      .then((rows) => {
        if (rows.length > 0) {
          const mapped = rows.map((row: PersonaDimension) => ({
            subject: row.dimension,
            A: row.score,
            fullMark: 100,
            description: row.description,
          }));
          setData(mapped);
        }
      })
      .catch((err) => {
        console.error("加载画像失败", err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const handleEdit = (index: number) => {
    setEditingIndex(index);
    setEditText(data[index].description);
  };

  const handleSave = async (index: number) => {
    const item = data[index];
    try {
      await updatePersona(item.subject, item.A, editText);
      const newData = [...data];
      newData[index].description = editText;
      setData(newData);
      setEditingIndex(null);
    } catch (err) {
      console.error("保存画像失败", err);
    }
  };

  const handleCancel = () => {
    setEditingIndex(null);
    setEditText("");
  };

  return (
    <JarvisFrame
      title="我的数字画像"
      status="online"
      onClose={onClose}
      onMinimize={onMinimize}
      className="w-[520px] h-[640px]"
      contentClassName="flex flex-col p-4"
    >
      {loading && (
        <div className="text-xs text-jarvis-muted mb-2">正在加载画像...</div>
      )}
      <div className="h-[260px] w-full mb-4">
        <ChartContainer config={{}} className="w-full h-full">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart cx="50%" cy="50%" outerRadius="70%" data={data}>
              <PolarGrid stroke="rgba(0, 212, 255, 0.15)" />
              <PolarAngleAxis dataKey="subject" tick={{ fill: "#94A3B8", fontSize: 12 }} />
              <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} />
              <Radar
                name="当前画像"
                dataKey="A"
                stroke="#00D4FF"
                strokeWidth={2}
                fill="#00D4FF"
                fillOpacity={0.25}
              />
            </RadarChart>
          </ResponsiveContainer>
        </ChartContainer>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        <Accordion className="w-full">
          {data.map((item, index) => (
            <AccordionItem key={item.subject} value={item.subject} className="border-jarvis-border/20">
              <AccordionTrigger className="text-jarvis-foreground hover:text-jarvis-primary hover:no-underline">
                <div className="flex items-center gap-2">
                  <span>{item.subject}</span>
                  <span className="text-xs text-jarvis-muted px-2 py-0.5 rounded-full bg-jarvis-surface">{item.A}/100</span>
                </div>
              </AccordionTrigger>
              <AccordionContent>
                {editingIndex === index ? (
                  <div className="space-y-2">
                    <Textarea
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      className="bg-jarvis-bg border-jarvis-border/30 text-jarvis-foreground min-h-[80px]"
                    />
                    <div className="flex gap-2 justify-end">
                      <Button size="sm" variant="outline" onClick={handleCancel} className="border-jarvis-border/30">
                        <X className="w-3 h-3 mr-1" /> 取消
                      </Button>
                      <Button size="sm" onClick={() => handleSave(index)} className="bg-jarvis-primary/20 text-jarvis-primary hover:bg-jarvis-primary/30 border border-jarvis-primary/30">
                        <Check className="w-3 h-3 mr-1" /> 保存
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-sm text-jarvis-muted leading-relaxed">{item.description}</p>
                    <Button size="sm" variant="outline" onClick={() => handleEdit(index)} className="border-jarvis-border/30">
                      <Pencil className="w-3 h-3 mr-1" /> 编辑
                    </Button>
                  </div>
                )}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </JarvisFrame>
  );
}
