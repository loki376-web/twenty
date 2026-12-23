import { FieldMetadataType, OrderByDirection } from 'twenty-shared/types';

import { GroupByWithRecordsService } from 'src/engine/api/common/common-query-runners/group-by/services/group-by-with-records.service';
import { type GroupByDefinition } from 'src/engine/api/common/common-query-runners/types/group-by-definition.type';
import { type CommonExtendedQueryRunnerContext } from 'src/engine/api/common/types/common-extended-query-runner-context.type';
import { type CommonSelectedFieldsResult } from 'src/engine/api/common/types/common-selected-fields-result.type';
import { type ObjectRecordOrderBy } from 'src/engine/api/graphql/workspace-query-builder/interfaces/object-record.interface';
import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { getFlatFieldMetadataMock } from 'src/engine/metadata-modules/flat-field-metadata/__mocks__/get-flat-field-metadata.mock';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import { getFlatObjectMetadataMock } from 'src/engine/metadata-modules/flat-object-metadata/__mocks__/get-flat-object-metadata.mock';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type WorkspaceSelectQueryBuilder } from 'src/engine/twenty-orm/query-builder/workspace-select-query-builder';
import { type WorkspaceRepository } from 'src/engine/twenty-orm/repository/workspace-repository';

const OBJECT_ID = 'opportunity-object-id';

const buildMetadata = () => {
  const idField = getFlatFieldMetadataMock({
    id: 'id-field-id',
    universalIdentifier: 'id-field-id',
    objectMetadataId: OBJECT_ID,
    type: FieldMetadataType.UUID,
    name: 'id',
  });

  const positionField = getFlatFieldMetadataMock({
    id: 'position-field-id',
    universalIdentifier: 'position-field-id',
    objectMetadataId: OBJECT_ID,
    type: FieldMetadataType.POSITION,
    name: 'position',
  });

  const stageField = getFlatFieldMetadataMock({
    id: 'stage-field-id',
    universalIdentifier: 'stage-field-id',
    objectMetadataId: OBJECT_ID,
    type: FieldMetadataType.TEXT,
    name: 'stage',
  });

  const fields = [idField, positionField, stageField];

  const flatFieldMetadataMaps: FlatEntityMaps<OrmFlatFieldMetadata> = {
    byUniversalIdentifier: Object.fromEntries(
      fields.map((field) => [field.universalIdentifier, field]),
    ),
    universalIdentifierById: Object.fromEntries(
      fields.map((field) => [field.id, field.universalIdentifier]),
    ),
    universalIdentifiersByApplicationId: {},
  };

  const flatObjectMetadata = getFlatObjectMetadataMock({
    id: OBJECT_ID,
    universalIdentifier: OBJECT_ID,
    nameSingular: 'opportunity',
    namePlural: 'opportunities',
    fieldIds: fields.map((field) => field.id),
  });

  const flatObjectMetadataMaps: FlatEntityMaps<FlatObjectMetadata> = {
    byUniversalIdentifier: { [OBJECT_ID]: flatObjectMetadata },
    universalIdentifierById: { [OBJECT_ID]: OBJECT_ID },
    universalIdentifiersByApplicationId: {},
  };

  return {
    flatObjectMetadata,
    flatObjectMetadataMaps,
    flatFieldMetadataMaps,
  };
};

const createService = () => {
  const service = new GroupByWithRecordsService();

  Object.assign(service, {
    processNestedRelationsHelper: {
      processNestedRelations: jest.fn().mockResolvedValue({}),
    },
    commonResultGettersService: {
      processRecord: jest.fn(({ record }) => Promise.resolve(record)),
    },
  });

  return service;
};

const resolveRowNumberExpression = async (
  orderByForRecords: ObjectRecordOrderBy,
): Promise<string> => {
  const service = createService();
  const metadata = buildMetadata();

  const selectedExpressions: Array<{ expression: string; alias?: string }> = [];

  const subQueryBuilder = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn((expression: string, alias?: string) => {
      selectedExpressions.push({ expression, alias });

      return subQueryBuilder;
    }),
    setParameters: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    applyRowLevelPermissions: jest.fn().mockResolvedValue(undefined),
    getQuery: jest.fn().mockReturnValue('SELECT 1'),
    getParameters: jest.fn().mockReturnValue({}),
  } as unknown as WorkspaceSelectQueryBuilder;

  const queryBuilderWithGroupBy = {
    limit: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([{ stage: 'NEW' }]),
  } as unknown as WorkspaceSelectQueryBuilder;

  const readRepository = {
    executeRaw: jest.fn().mockResolvedValue([]),
  } as unknown as WorkspaceRepository;

  const groupByDefinitions: GroupByDefinition[] = [
    {
      columnNameWithQuotes: '"opportunity"."stage"',
      expression: '"opportunity"."stage"',
      alias: 'stage',
    },
  ];

  const selectedFieldsResult = {
    select: { id: true },
    relations: {},
    aggregates: {},
    all: { id: true },
  } as unknown as CommonSelectedFieldsResult;

  const queryRunnerContext = {
    ...metadata,
    authContext: { workspace: { id: 'workspace-id' } },
    measureQueryPhase: jest.fn(),
  } as unknown as CommonExtendedQueryRunnerContext;

  await service.resolveWithRecords({
    queryBuilderWithGroupBy,
    queryBuilderWithFiltersAndWithoutGroupBy: subQueryBuilder,
    groupByDefinitions,
    selectedFieldsResult,
    queryRunnerContext,
    readRepository,
    orderByForRecords,
    nestedRelationsReadPathOptions: {
      commonQueryParser: undefined,
    } as never,
  });

  const rowNumberSelection = selectedExpressions.find(
    ({ alias }) => alias === 'record_row_number',
  );

  if (!rowNumberSelection) {
    throw new Error('record_row_number selection was not added');
  }

  return rowNumberSelection.expression;
};

describe('GroupByWithRecordsService', () => {
  it('appends the default id tie-breaker when ordering records by position', async () => {
    const expression = await resolveRowNumberExpression([
      { position: OrderByDirection.AscNullsFirst },
    ]);

    expect(expression).toBe(
      'ROW_NUMBER() OVER (PARTITION BY "opportunity"."stage" ORDER BY "opportunity"."position" ASC NULLS FIRST, "opportunity"."id" ASC NULLS LAST)',
    );
  });

  it('orders by the default id tie-breaker when no orderByForRecords is provided', async () => {
    const expression = await resolveRowNumberExpression([]);

    expect(expression).toBe(
      'ROW_NUMBER() OVER (PARTITION BY "opportunity"."stage" ORDER BY "opportunity"."id" ASC NULLS LAST)',
    );
  });

  it('keeps an explicit caller id ordering ahead of the default tie-breaker', async () => {
    const expression = await resolveRowNumberExpression([
      { position: OrderByDirection.AscNullsFirst },
      { id: OrderByDirection.DescNullsLast },
    ]);

    expect(expression).toBe(
      'ROW_NUMBER() OVER (PARTITION BY "opportunity"."stage" ORDER BY "opportunity"."position" ASC NULLS FIRST, "opportunity"."id" DESC NULLS LAST)',
    );
  });
});
