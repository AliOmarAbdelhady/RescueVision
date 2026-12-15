import { fireEvent, render } from "@testing-library/react-native";
import { Action, Field } from "@rescuevision/ui/native";

test("native controls expose Arabic labels and respect disabled actions", async () => {
  const press = jest.fn();
  const change = jest.fn();
  const view = await render(<>
    <Field label="الاسم" value="" maxLength={20} onChange={change} error="مطلوب" />
    <Action label="إرسال" disabled onPress={press} />
  </>);
  await fireEvent.changeText(view.getByLabelText("الاسم"), "علي");
  expect(change).toHaveBeenCalledWith("علي");
  await fireEvent.press(view.getByRole("button", { name: "إرسال" }));
  expect(press).not.toHaveBeenCalled();
});
