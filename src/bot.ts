import {
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  SlashCommandBuilder,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type InteractionEditReplyOptions,
} from 'discord.js';
import {
  DEPARTMENTS,
  defaultYear,
  departmentById,
} from './constants.js';
import { errorMessage, logger } from './logger.js';
import { formatSyllabus } from './format.js';
import {
  buildIndex,
  ensureIndex,
  findSubject,
  gradeLabel,
  indexedSubjects,
  loadSyllabus,
} from './index-store.js';
import type { SubjectRef } from './types.js';

function departmentChoices(): { name: string; value: string }[] {
  return DEPARTMENTS.map((department) => ({
    name: department.name,
    value: department.id,
  }));
}

const command = new SlashCommandBuilder()
  .setName('syllabus')
  .setDescription('富山高専のシラバスを表示します')
  .addStringOption((option) =>
    option
      .setName('学科')
      .setDescription('学科を選びます')
      .setRequired(true)
      .setAutocomplete(true),
  )
  .addIntegerOption((option) =>
    option
      .setName('学年')
      .setDescription('学年を選びます')
      .setRequired(true)
      .addChoices(
        { name: '1年', value: 1 },
        { name: '2年', value: 2 },
        { name: '3年', value: 3 },
        { name: '4年', value: 4 },
        { name: '5年', value: 5 },
        { name: '専1年', value: 6 },
        { name: '専2年', value: 7 },
      ),
  )
  .addStringOption((option) =>
    option
      .setName('科目名')
      .setDescription('科目名を入力します（候補から選べます）')
      .setRequired(true)
      .setAutocomplete(true),
  )
  .addBooleanOption((option) =>
    option
      .setName('詳細')
      .setDescription('概要も表示します（既定: オフ）')
      .setRequired(false),
  );

async function replyPublic(
  interaction: ChatInputCommandInteraction,
  payload: InteractionEditReplyOptions,
): Promise<void> {
  // deferReply は ephemeral を指定しない（既定で公開）
  await interaction.editReply(payload);
}

async function handleAutocomplete(interaction: AutocompleteInteraction): Promise<void> {
  const focused = interaction.options.getFocused(true);
  const year = String(defaultYear());

  try {
    if (focused.name === '学科') {
      const query = focused.value.trim();
      const choices = departmentChoices().filter((choice) =>
        query === '' ? true : choice.name.includes(query),
      );
      await interaction.respond(choices.slice(0, 25));
      return;
    }

    if (focused.name === '科目名') {
      const departmentId = interaction.options.getString('学科');
      const grade = interaction.options.getInteger('学年');
      const query = String(focused.value ?? '').trim();

      if (indexedSubjects().length === 0) {
        await buildIndex(year).catch((error: unknown) => {
          logger.warn(`autocomplete のインデックス構築に失敗しました: ${errorMessage(error)}`);
        });
      }

      let subjects = indexedSubjects();
      if (departmentId) {
        const known = departmentById(departmentId);
        if (known) subjects = subjects.filter((subject) => subject.departmentId === departmentId);
      }
      if (grade !== null) {
        subjects = subjects.filter((subject) => subject.grades.includes(grade));
      }

      const normalizedQuery = query.normalize('NFKC').toLowerCase();
      const matched = subjects
        .filter((subject) =>
          normalizedQuery === '' ? true : subject.name.normalize('NFKC').toLowerCase().includes(normalizedQuery),
        )
        .slice(0, 25)
        .map((subject) => ({
          name: `${subject.name}（${gradeLabel(subject)}）`.slice(0, 100),
          value: subject.name.slice(0, 100),
        }));

      await interaction.respond(matched);
      return;
    }

    await interaction.respond([]);
  } catch (error) {
    logger.warn(`autocomplete に失敗しました: ${errorMessage(error)}`);
    if (!interaction.responded) await interaction.respond([]);
  }
}

async function findAutocompleteSubject(
  subjects: SubjectRef[],
  departmentId: string,
  grade: number,
  name: string,
): Promise<SubjectRef | null> {
  const exact = findSubject(subjects, {
    departmentId,
    grade: String(grade),
    name,
    year: String(defaultYear()),
  });
  if (exact) return exact;

  const normalized = name.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const inDepartment = subjects.filter(
    (subject) => subject.departmentId === departmentId && subject.grades.includes(grade),
  );

  return (
    inDepartment.find((subject) => subject.name.normalize('NFKC').toLowerCase() === normalized) ??
    inDepartment.find((subject) =>
      subject.name.normalize('NFKC').toLowerCase().includes(normalized),
    ) ??
    null
  );
}

async function handleShow(interaction: ChatInputCommandInteraction): Promise<void> {
  const departmentId = interaction.options.getString('学科', true);
  const grade = interaction.options.getInteger('学年', true);
  const name = interaction.options.getString('科目名', true);
  const detail = interaction.options.getBoolean('詳細') ?? false;

  const department = departmentById(departmentId);
  if (!department) {
    await replyPublic(interaction, {
      content: '学科の指定が正しくありません。候補から選び直してください。',
    });
    return;
  }

  const year = String(defaultYear());
  const subjects = await ensureIndex(year);
  const subject = await findAutocompleteSubject(subjects, departmentId, grade, name);

  if (!subject) {
    await replyPublic(interaction, {
      content: `${department.name} ${grade >= 6 ? `専${grade - 5}年` : `${grade}年`}に「${name}」が見つかりませんでした。\n科目名の候補から選び直してください。`,
    });
    return;
  }

  const syllabus = await loadSyllabus(subject);
  const payload = formatSyllabus(subject, syllabus, { detail });

  const embed = new EmbedBuilder()
    .setTitle(payload.title)
    .setURL(payload.url)
    .setColor(0x1f6feb)
    .addFields(payload.fields)
    .setFooter({ text: payload.footer });

  await replyPublic(interaction, {
    embeds: [embed],
    allowedMentions: { parse: [] },
  });
}

export function buildClient(): Client {
  return new Client({ intents: [GatewayIntentBits.Guilds] });
}

export async function registerCommands(client: Client): Promise<void> {
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  if (!client.application) throw new Error('application が未初期化です');

  const body = [command.toJSON()];
  if (guildId) {
    const guild = await client.guilds.fetch(guildId);
    await guild.commands.set(body);
    logger.info(`ギルド ${guildId} に /syllabus を登録しました`);
    return;
  }

  await client.application.commands.set(body);
  logger.info('/syllabus をグローバル登録しました');
}

export async function startBot(): Promise<void> {
  const token = process.env.DISCORD_TOKEN?.trim();
  if (!token) {
    logger.error(
      'DISCORD_TOKEN が設定されていません。systemd では EnvironmentFile、開発時は node --env-file-if-exists=.env で渡してください。',
    );
    process.exit(1);
  }

  const client = buildClient();

  client.once(Events.ClientReady, (readyClient) => {
    logger.info(`${readyClient.user.tag} としてログインしました`);

    const year = String(defaultYear());
    void buildIndex(year).catch((error: unknown) => {
      logger.warn(`起動時の科目インデックス構築に失敗しました: ${errorMessage(error)}`);
    });
    void registerCommands(readyClient).catch((error: unknown) => {
      logger.error(`コマンドの登録に失敗しました: ${errorMessage(error)}`);
    });
  });

  client.on(Events.InteractionCreate, (interaction) => {
    void (async () => {
      if (interaction.isAutocomplete()) {
        await handleAutocomplete(interaction);
        return;
      }
      if (!interaction.isChatInputCommand() || interaction.commandName !== 'syllabus') return;

      await interaction.deferReply();

      try {
        await handleShow(interaction);
      } catch (error) {
        logger.error(`シラバスの取得に失敗しました: ${errorMessage(error)}`);
        await replyPublic(interaction, {
          content: `シラバスを取得できませんでした。時間をおいて試してください。\n\`${errorMessage(error)}\``,
        });
      }
    })().catch((error: unknown) => {
      logger.error(`interaction の処理に失敗しました: ${errorMessage(error)}`);
    });
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info(`${signal} を受信しました。停止します。`);
    await client.destroy();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await client.login(token);
  } catch (error) {
    logger.error(`ログインに失敗しました: ${errorMessage(error)}`);
    process.exit(1);
  }
}
