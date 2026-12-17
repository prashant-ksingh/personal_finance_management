import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:prfc_app/src/ui/common.dart';

void main() {
  Future<Size> inside(WidgetTester tester, Size screen) async {
    tester.view.physicalSize = screen;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    late Size told;
    await tester.pumpWidget(MaterialApp(
      builder: (context, child) => TabletFrame(child: child!),
      home: Builder(builder: (context) {
        told = MediaQuery.sizeOf(context);
        return const SizedBox.expand(key: Key('page'));
      }),
    ));
    expect(tester.getSize(find.byKey(const Key('page'))), told);
    return told;
  }

  testWidgets('a phone is untouched; a tablet keeps a readable width in the middle', (tester) async {
    expect(await inside(tester, const Size(390, 844)), const Size(390, 844));
    expect(await inside(tester, const Size(1180, 820)), const Size(760, 820));
    expect(tester.getTopLeft(find.byKey(const Key('page'))).dx, 210);
  });
}
